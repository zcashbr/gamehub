/**
 * Implementação em memória do RunRepository.
 *
 * Usada em testes de unidade do RunService: valida a lógica de orquestração sem
 * tocar em banco. Também serve de referência viva do contrato — se esta e a
 * implementação Prisma divergirem em comportamento, algo está errado.
 */

import { compareRankedRuns, type RunStatus } from "@gamehub/domain";
import type {
  RunRepository,
  CreateRunInput,
  RecordResponseInput,
  FinalizeRunInput,
} from "./run-repository.js";
import type {
  RunRecord,
  RunQuestionRecord,
  ResponseRecord,
  RunScoreRecord,
  RankingEntry,
  RunExportRow,
} from "./types.js";

let counter = 0;
function id(prefix: string): string {
  counter += 1;
  return `${prefix}_${counter}`;
}

export class InMemoryRunRepository implements RunRepository {
  private runsById = new Map<string, RunRecord>();
  private questionsByRun = new Map<string, RunQuestionRecord[]>();
  private responsesByRun = new Map<string, ResponseRecord[]>();
  private scoresByRun = new Map<string, RunScoreRecord>();

  async createRun(
    input: CreateRunInput,
  ): Promise<{ run: RunRecord; questions: RunQuestionRecord[] }> {
    const runId = id("run");
    const run: RunRecord = {
      id: runId,
      gameId: input.gameId,
      playerName: input.playerName,
      wallet: input.wallet,
      status: "IN_PROGRESS",
      startedAt: new Date(),
      finishedAt: null,
      durationMs: null,
      quizId: input.quizId,
      seasonId: input.seasonId,
    };
    this.runsById.set(runId, run);

    const questions: RunQuestionRecord[] = input.questions.map((q) => ({
      id: id("rq"),
      runId,
      sourceQuestionId: q.sourceQuestionId,
      prompt: q.prompt,
      position: q.position,
      timeSec: q.timeSec,
      points: q.points,
      options: q.options.map((o) => ({ ...o })),
    }));
    this.questionsByRun.set(runId, questions);
    this.responsesByRun.set(runId, []);

    return { run, questions };
  }

  async findRun(runId: string): Promise<RunRecord | null> {
    return this.runsById.get(runId) ?? null;
  }

  async findRunQuestions(runId: string): Promise<RunQuestionRecord[]> {
    return [...(this.questionsByRun.get(runId) ?? [])].sort(
      (a, b) => a.position - b.position,
    );
  }

  async recordResponse(
    input: RecordResponseInput,
  ): Promise<{ created: boolean; response: ResponseRecord }> {
    const list = this.responsesByRun.get(input.runId) ?? [];
    const existing = list.find(
      (r) => r.runQuestionId === input.runQuestionId,
    );
    if (existing) {
      // Idempotência: já respondida, retorna a existente sem criar outra.
      return { created: false, response: existing };
    }
    const response: ResponseRecord = {
      id: id("resp"),
      runId: input.runId,
      runQuestionId: input.runQuestionId,
      chosenPosition: input.chosenPosition,
      isCorrect: input.isCorrect,
      answerMs: input.answerMs,
      pointsAwarded: input.pointsAwarded,
    };
    list.push(response);
    this.responsesByRun.set(input.runId, list);
    return { created: true, response };
  }

  async findResponses(runId: string): Promise<ResponseRecord[]> {
    return [...(this.responsesByRun.get(runId) ?? [])];
  }

  async finalizeRun(input: FinalizeRunInput): Promise<RunScoreRecord> {
    const run = this.runsById.get(input.runId);
    if (run) {
      // Idempotência: se já finalizada, não sobrescreve o placar.
      if (run.status !== "COMPLETED") {
        run.status = input.status;
        run.finishedAt = input.finishedAt;
        run.durationMs = input.durationMs;
      }
    }
    const existingScore = this.scoresByRun.get(input.runId);
    if (existingScore) return existingScore;

    const score: RunScoreRecord = {
      id: id("score"),
      runId: input.runId,
      points: input.score.points,
      durationMs: input.score.durationMs,
      correct: input.score.correct,
    };
    this.scoresByRun.set(input.runId, score);
    return score;
  }

  async findScore(runId: string): Promise<RunScoreRecord | null> {
    return this.scoresByRun.get(runId) ?? null;
  }

  async ranking(
    gameId: string,
    seasonId: string | null,
    limit: number,
    quizId?: string | null,
  ): Promise<RankingEntry[]> {
    const entries: RankingEntry[] = [];
    for (const [runId, score] of this.scoresByRun) {
      const run = this.runsById.get(runId);
      if (!run) continue;
      if (run.gameId !== gameId) continue;
      if (seasonId !== null && run.seasonId !== seasonId) continue;
      // Filtro por nível: quando quizId é fornecido, só partidas daquele quiz.
      if (quizId != null && run.quizId !== quizId) continue;
      entries.push({
        runId,
        playerName: run.playerName,
        points: score.points,
        durationMs: score.durationMs,
        correct: score.correct,
      });
    }
    entries.sort((a, b) =>
      compareRankedRuns(
        { id: a.runId, points: a.points, durationMs: a.durationMs },
        { id: b.runId, points: b.points, durationMs: b.durationMs },
      ),
    );
    return entries.slice(0, limit);
  }

  async exportAllRuns(gameId: string): Promise<RunExportRow[]> {
    const rows: RunExportRow[] = [];
    for (const [runId, score] of this.scoresByRun) {
      const run = this.runsById.get(runId);
      if (!run || run.gameId !== gameId) continue;
      rows.push({
        runId,
        playerName: run.playerName,
        wallet: run.wallet ?? null,
        points: score.points,
        correct: score.correct,
        durationMs: score.durationMs,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt ?? null,
        status: run.status,
      });
    }
    rows.sort((a, b) =>
      compareRankedRuns(
        { id: a.runId, points: a.points, durationMs: a.durationMs },
        { id: b.runId, points: b.points, durationMs: b.durationMs },
      ),
    );
    return rows;
  }

  async deleteAllRuns(gameId: string): Promise<number> {
    let count = 0;
    for (const [runId, run] of [...this.runsById]) {
      if (run.gameId !== gameId) continue;
      this.runsById.delete(runId);
      this.questionsByRun.delete(runId);
      this.responsesByRun.delete(runId);
      this.scoresByRun.delete(runId);
      count += 1;
    }
    return count;
  }

  /** Helper de teste: força um status arbitrário numa partida. */
  _setStatus(runId: string, status: RunStatus): void {
    const run = this.runsById.get(runId);
    if (run) run.status = status;
  }
}