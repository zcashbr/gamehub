/**
 * RunService — o ciclo de vida de uma partida.
 *
 * Orquestra o domínio (scoring) e a persistência (RunRepository). Não conhece
 * Prisma: recebe um RunRepository por injeção. Regras de negócio ficam aqui;
 * regras puras (cálculo de placar) vêm de @gamehub/domain.
 *
 * Fluxo: startRun → (submitAnswer)* → finishRun → getRanking.
 */

import {
  scoreRun,
  ConflictError,
  NotFoundError,
  ValidationError,
  type AnsweredQuestion,
} from "@gamehub/domain";
import type {
  RunRepository,
  CreateRunInput,
} from "../repositories/run-repository.js";
import type {
  RunRecord,
  RunQuestionRecord,
  PlayableQuestion,
  RankingEntry,
  RunExportRow,
} from "../repositories/types.js";

export interface StartRunInput {
  gameId: string;
  playerName: string;
  /** Carteira opcional; aparada aqui e limitada em tamanho. Sem validação de formato. */
  wallet?: string | null;
  quizId: string | null;
  seasonId: string | null;
  questions: PlayableQuestion[];
  /** Captura de carteira habilitada pelo admin. Se false, wallet é ignorada. */
  walletCaptureEnabled: boolean;
}

export interface SubmitAnswerInput {
  runId: string;
  runQuestionId: string;
  /** Posição da opção escolhida; null se o tempo esgotou sem resposta. */
  chosenPosition: number | null;
  /** Tempo de resposta em ms desde a exibição da pergunta. */
  answerMs: number | null;
}

/** Limite de tamanho para o campo de carteira (evita colar texto gigante). */
const WALLET_MAX_LENGTH = 512;
/** Limites do nome do jogador. */
const PLAYER_NAME_MAX_LENGTH = 60;

export class RunService {
  constructor(private readonly runs: RunRepository) {}

  /**
   * Inicia uma partida. Valida nome e carteira (sanitização, não formato),
   * e persiste o snapshot de perguntas. A partida nasce IN_PROGRESS.
   */
  async startRun(input: StartRunInput): Promise<{
    run: RunRecord;
    questions: RunQuestionRecord[];
  }> {
    const playerName = this.sanitizePlayerName(input.playerName);

    // Carteira só é considerada se a captura estiver habilitada pelo admin.
    const wallet = input.walletCaptureEnabled
      ? this.sanitizeWallet(input.wallet)
      : null;

    if (!Array.isArray(input.questions) || input.questions.length === 0) {
      throw new ValidationError("A partida precisa de ao menos uma pergunta");
    }

    const createInput: CreateRunInput = {
      gameId: input.gameId,
      playerName,
      wallet,
      quizId: input.quizId,
      seasonId: input.seasonId,
      questions: input.questions,
    };

    return this.runs.createRun(createInput);
  }

  /**
   * Registra a resposta do jogador a uma pergunta. Idempotente: uma pergunta só
   * pode ser respondida uma vez por partida. Calcula acerto e pontos com base no
   * snapshot da pergunta (não na definição, que pode ter mudado).
   */
  async submitAnswer(input: SubmitAnswerInput): Promise<{
    recorded: boolean;
    isCorrect: boolean;
    pointsAwarded: number;
  }> {
    const run = await this.runs.findRun(input.runId);
    if (!run) throw new NotFoundError("Partida");
    if (run.status !== "IN_PROGRESS") {
      throw new ConflictError("Esta partida não está em andamento");
    }

    const questions = await this.runs.findRunQuestions(input.runId);
    const question = questions.find((q) => q.id === input.runQuestionId);
    if (!question) throw new NotFoundError("Pergunta da partida");

    // Determina acerto e pontos a partir do SNAPSHOT (fonte de verdade da partida).
    const { isCorrect, pointsAwarded } = this.evaluateAnswer(
      question,
      input.chosenPosition,
    );

    const result = await this.runs.recordResponse({
      runId: input.runId,
      runQuestionId: input.runQuestionId,
      chosenPosition: input.chosenPosition,
      isCorrect,
      answerMs: input.answerMs,
      pointsAwarded,
    });

    return {
      recorded: result.created,
      isCorrect: result.response.isCorrect,
      pointsAwarded: result.response.pointsAwarded,
    };
  }

  /**
   * Finaliza a partida: agrega as respostas em um placar (via domínio) e
   * persiste. Retorna o placar final. Idempotente no repositório.
   */
  async finishRun(
    runId: string,
    totalDurationMs?: number,
    now: Date = new Date(),
  ): Promise<{
    points: number;
    correct: number;
    total: number;
    durationMs: number;
  }> {
    const run = await this.runs.findRun(runId);
    if (!run) throw new NotFoundError("Partida");
    if (run.status === "COMPLETED") {
      // Já finalizada: retorna o placar PERSISTIDO, sem recomputar. Isso garante
      // idempotência real — uma segunda chamada não altera nada nem é afetada
      // por um novo totalDurationMs.
      const saved = await this.runs.findScore(runId);
      if (saved) {
        return {
          points: saved.points,
          correct: saved.correct,
          total: (await this.runs.findRunQuestions(runId)).length,
          durationMs: saved.durationMs,
        };
      }
      // Caso raro: marcada como completa sem placar salvo. Recomputa como fallback.
      return this.computeScore(runId, totalDurationMs, run.startedAt, now);
    }
    if (run.status !== "IN_PROGRESS") {
      throw new ConflictError("Esta partida não pode ser finalizada");
    }

    const score = await this.computeScore(
      runId,
      totalDurationMs,
      run.startedAt,
      now,
    );

    await this.runs.finalizeRun({
      runId,
      status: "COMPLETED",
      finishedAt: now,
      durationMs: score.durationMs,
      score: {
        points: score.points,
        durationMs: score.durationMs,
        correct: score.correct,
      },
    });

    return score;
  }

  /** Retorna o ranking de uma season (ou geral) já ordenado. */
  async getRanking(
    gameId: string,
    seasonId: string | null = null,
    limit = 20,
    quizId: string | null = null,
  ): Promise<RankingEntry[]> {
    const safeLimit = Math.max(1, Math.min(limit, 100));
    return this.runs.ranking(gameId, seasonId, safeLimit, quizId);
  }

  /** Exporta todas as partidas finalizadas (para backup antes de limpar). */
  async exportRuns(gameId: string): Promise<RunExportRow[]> {
    return this.runs.exportAllRuns(gameId);
  }

  /**
   * Apaga todas as partidas de um jogo (ranking zerado). Quizzes e perguntas
   * permanecem intactos. Retorna quantas partidas foram apagadas.
   */
  async clearRuns(gameId: string): Promise<number> {
    return this.runs.deleteAllRuns(gameId);
  }

  // --- helpers privados ---

  private async computeScore(
    runId: string,
    totalDurationMs: number | undefined,
    startedAt: Date,
    now: Date,
  ) {
    const [questions, responses] = await Promise.all([
      this.runs.findRunQuestions(runId),
      this.runs.findResponses(runId),
    ]);

    // Monta a lista de respostas para o scoring do domínio, na ordem das perguntas.
    const answers: AnsweredQuestion[] = questions.map((q) => {
      const response = responses.find((r) => r.runQuestionId === q.id);
      return {
        points: q.points,
        isCorrect: response?.isCorrect ?? false,
        answerMs: response?.answerMs ?? null,
      };
    });

    // Duração: preferir a medida ponta-a-ponta; se não vier, usar o relógio.
    const measured =
      typeof totalDurationMs === "number"
        ? totalDurationMs
        : Math.max(0, now.getTime() - startedAt.getTime());

    return scoreRun(answers, measured);
  }

  private evaluateAnswer(
    question: RunQuestionRecord,
    chosenPosition: number | null,
  ): { isCorrect: boolean; pointsAwarded: number } {
    if (chosenPosition == null) {
      return { isCorrect: false, pointsAwarded: 0 };
    }
    const chosen = question.options.find((o) => o.position === chosenPosition);
    const isCorrect = chosen?.isCorrect === true;
    return {
      isCorrect,
      pointsAwarded: isCorrect ? question.points : 0,
    };
  }

  private sanitizePlayerName(value: unknown): string {
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new ValidationError("O nome do jogador é obrigatório");
    }
    const trimmed = value.trim();
    if (trimmed.length > PLAYER_NAME_MAX_LENGTH) {
      throw new ValidationError(
        `O nome do jogador não pode exceder ${PLAYER_NAME_MAX_LENGTH} caracteres`,
      );
    }
    return trimmed;
  }

  private sanitizeWallet(value: unknown): string | null {
    if (value == null) return null;
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    // Sem validação de formato (decisão do projeto): apenas apara e limita.
    return trimmed.slice(0, WALLET_MAX_LENGTH);
  }
}