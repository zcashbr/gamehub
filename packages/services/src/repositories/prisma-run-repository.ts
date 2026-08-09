/**
 * Implementação Prisma do RunRepository.
 *
 * Traduz entre os modelos do Prisma/SQLite e os tipos do repositório. O
 * RunService não conhece esta classe — depende só da interface RunRepository.
 *
 * Decisões:
 *   - createRun e finalizeRun usam transações ($transaction) para atomicidade:
 *     a partida e seu snapshot de perguntas são criados juntos ou nada é criado.
 *   - As opções de cada pergunta são serializadas em optionsJson (o schema
 *     guarda como String, pois SQLite não tem arrays nativos).
 *   - A idempotência de resposta usa o unique constraint (runId, runQuestionId):
 *     uma segunda tentativa cai no catch de violação e retorna a existente.
 */

import { isRunStatus, type RunStatus } from "@gamehub/domain";
import type { PrismaClient, Prisma } from "@gamehub/data";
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
  PlayableOption,
} from "./types.js";

/** Código de erro do Prisma para violação de unique constraint. */
const UNIQUE_VIOLATION = "P2002";

export class PrismaRunRepository implements RunRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createRun(
    input: CreateRunInput,
  ): Promise<{ run: RunRecord; questions: RunQuestionRecord[] }> {
    // Transação: cria a partida e todas as perguntas-snapshot atomicamente.
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const run = await tx.gameRun.create({
        data: {
          gameId: input.gameId,
          playerName: input.playerName,
          wallet: input.wallet,
          status: "IN_PROGRESS",
          quizId: input.quizId,
          seasonId: input.seasonId,
        },
      });

      const questions: RunQuestionRecord[] = [];
      for (const q of input.questions) {
        const created = await tx.runQuestion.create({
          data: {
            runId: run.id,
            sourceQuestionId: q.sourceQuestionId,
            prompt: q.prompt,
            position: q.position,
            timeSec: q.timeSec,
            points: q.points,
            optionsJson: JSON.stringify(q.options),
          },
        });
        questions.push(this.toRunQuestionRecord(created));
      }

      return { run: this.toRunRecord(run), questions };
    });
  }

  async findRun(runId: string): Promise<RunRecord | null> {
    const run = await this.prisma.gameRun.findUnique({ where: { id: runId } });
    return run ? this.toRunRecord(run) : null;
  }

  async findRunQuestions(runId: string): Promise<RunQuestionRecord[]> {
    const rows = await this.prisma.runQuestion.findMany({
      where: { runId },
      orderBy: { position: "asc" },
    });
    return rows.map((r) => this.toRunQuestionRecord(r));
  }

  async recordResponse(
    input: RecordResponseInput,
  ): Promise<{ created: boolean; response: ResponseRecord }> {
    try {
      const created = await this.prisma.response.create({
        data: {
          runId: input.runId,
          runQuestionId: input.runQuestionId,
          chosenPosition: input.chosenPosition,
          isCorrect: input.isCorrect,
          answerMs: input.answerMs,
          pointsAwarded: input.pointsAwarded,
        },
      });
      return { created: true, response: this.toResponseRecord(created) };
    } catch (error) {
      // Idempotência: se já existe resposta para (runId, runQuestionId), o unique
      // constraint dispara P2002. Retornamos a resposta existente sem duplicar.
      if (this.isUniqueViolation(error)) {
        const existing = await this.prisma.response.findUnique({
          where: {
            runId_runQuestionId: {
              runId: input.runId,
              runQuestionId: input.runQuestionId,
            },
          },
        });
        if (existing) {
          return { created: false, response: this.toResponseRecord(existing) };
        }
      }
      throw error;
    }
  }

  async findResponses(runId: string): Promise<ResponseRecord[]> {
    const rows = await this.prisma.response.findMany({ where: { runId } });
    return rows.map((r) => this.toResponseRecord(r));
  }

  async findScore(runId: string): Promise<RunScoreRecord | null> {
    const score = await this.prisma.runScore.findUnique({ where: { runId } });
    return score ? this.toScoreRecord(score) : null;
  }

  async finalizeRun(input: FinalizeRunInput): Promise<RunScoreRecord> {
    // Transação: marca a partida como finalizada e cria o placar juntos.
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Se já existe placar, a partida já foi finalizada: retorna sem alterar
      // (idempotência).
      const existing = await tx.runScore.findUnique({
        where: { runId: input.runId },
      });
      if (existing) {
        return this.toScoreRecord(existing);
      }

      await tx.gameRun.update({
        where: { id: input.runId },
        data: {
          status: input.status,
          finishedAt: input.finishedAt,
          durationMs: input.durationMs,
        },
      });

      const score = await tx.runScore.create({
        data: {
          runId: input.runId,
          points: input.score.points,
          durationMs: input.score.durationMs,
          correct: input.score.correct,
        },
      });

      return this.toScoreRecord(score);
    });
  }

  async ranking(
    gameId: string,
    seasonId: string | null,
    limit: number,
    quizId?: string | null,
  ): Promise<RankingEntry[]> {
    // Junta score + run e ordena por pontos desc, duração asc, runId asc.
    // O runId como último critério garante desempate estável e determinístico.
    const scores = await this.prisma.runScore.findMany({
      where: {
        run: {
          gameId,
          ...(seasonId !== null ? { seasonId } : {}),
          ...(quizId != null ? { quizId } : {}),
          status: "COMPLETED",
        },
      },
      include: { run: true },
      orderBy: [
        { points: "desc" },
        { durationMs: "asc" },
        { runId: "asc" },
      ],
      take: limit,
    });

    return scores.map((s) => ({
      runId: s.runId,
      playerName: s.run.playerName,
      points: s.points,
      durationMs: s.durationMs,
      correct: s.correct,
    }));
  }

  async exportAllRuns(gameId: string): Promise<RunExportRow[]> {
    // Todas as partidas finalizadas, com placar, na ordem do ranking.
    const scores = await this.prisma.runScore.findMany({
      where: { run: { gameId, status: "COMPLETED" } },
      include: { run: true },
      orderBy: [
        { points: "desc" },
        { durationMs: "asc" },
        { runId: "asc" },
      ],
    });

    return scores.map((s) => ({
      runId: s.runId,
      playerName: s.run.playerName,
      wallet: s.run.wallet ?? null,
      points: s.points,
      correct: s.correct,
      durationMs: s.durationMs,
      startedAt: s.run.startedAt,
      finishedAt: s.run.finishedAt ?? null,
      status: s.run.status as RunExportRow["status"],
    }));
  }

  async deleteAllRuns(gameId: string): Promise<number> {
    // Apaga as partidas do jogo. RunQuestion, Response e RunScore caem em
    // cascata (onDelete: Cascade no schema). Quiz/Question NÃO são tocados.
    const result = await this.prisma.gameRun.deleteMany({ where: { gameId } });
    return result.count;
  }

  // --- tradutores Prisma → tipos do repositório ---

  private toRunRecord(row: {
    id: string;
    gameId: string;
    playerName: string;
    wallet: string | null;
    status: string;
    startedAt: Date;
    finishedAt: Date | null;
    durationMs: number | null;
    quizId: string | null;
    seasonId: string | null;
  }): RunRecord {
    return {
      id: row.id,
      gameId: row.gameId,
      playerName: row.playerName,
      wallet: row.wallet,
      status: this.coerceStatus(row.status),
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      durationMs: row.durationMs,
      quizId: row.quizId,
      seasonId: row.seasonId,
    };
  }

  private toRunQuestionRecord(row: {
    id: string;
    runId: string;
    sourceQuestionId: string | null;
    prompt: string;
    position: number;
    timeSec: number;
    points: number;
    optionsJson: string;
  }): RunQuestionRecord {
    return {
      id: row.id,
      runId: row.runId,
      sourceQuestionId: row.sourceQuestionId,
      prompt: row.prompt,
      position: row.position,
      timeSec: row.timeSec,
      points: row.points,
      options: this.parseOptions(row.optionsJson),
    };
  }

  private toResponseRecord(row: {
    id: string;
    runId: string;
    runQuestionId: string;
    chosenPosition: number | null;
    isCorrect: boolean;
    answerMs: number | null;
    pointsAwarded: number;
  }): ResponseRecord {
    return {
      id: row.id,
      runId: row.runId,
      runQuestionId: row.runQuestionId,
      chosenPosition: row.chosenPosition,
      isCorrect: row.isCorrect,
      answerMs: row.answerMs,
      pointsAwarded: row.pointsAwarded,
    };
  }

  private toScoreRecord(row: {
    id: string;
    runId: string;
    points: number;
    durationMs: number;
    correct: number;
  }): RunScoreRecord {
    return {
      id: row.id,
      runId: row.runId,
      points: row.points,
      durationMs: row.durationMs,
      correct: row.correct,
    };
  }

  private parseOptions(json: string): PlayableOption[] {
    try {
      const parsed = JSON.parse(json) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.map((o) => ({
        text: String((o as PlayableOption).text ?? ""),
        position: Number((o as PlayableOption).position ?? 0),
        isCorrect: (o as PlayableOption).isCorrect === true,
      }));
    } catch {
      return [];
    }
  }

  private coerceStatus(value: string): RunStatus {
    return isRunStatus(value) ? value : "IN_PROGRESS";
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === UNIQUE_VIOLATION
    );
  }
}