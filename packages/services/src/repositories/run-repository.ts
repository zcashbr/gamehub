/**
 * Contrato de persistência de partidas.
 *
 * O RunService depende desta interface, não do Prisma. Qualquer implementação
 * (Prisma real, mock em memória) que a satisfaça serve. Isso torna o serviço
 * testável sem banco e o mecanismo de persistência trocável.
 */

import type {
  PlayableQuestion,
  RunRecord,
  RunQuestionRecord,
  ResponseRecord,
  RunScoreRecord,
  RankingEntry,
  RunExportRow,
} from "./types.js";
import type { RunStatus } from "@gamehub/domain";

export interface CreateRunInput {
  gameId: string;
  playerName: string;
  wallet: string | null;
  quizId: string | null;
  seasonId: string | null;
  /** Snapshot das perguntas a jogar, já resolvidas e ordenadas. */
  questions: PlayableQuestion[];
}

export interface RecordResponseInput {
  runId: string;
  runQuestionId: string;
  chosenPosition: number | null;
  isCorrect: boolean;
  answerMs: number | null;
  pointsAwarded: number;
}

export interface FinalizeRunInput {
  runId: string;
  status: RunStatus;
  finishedAt: Date;
  durationMs: number;
  score: {
    points: number;
    durationMs: number;
    correct: number;
  };
}

export interface RunRepository {
  /**
   * Cria uma partida com seu snapshot de perguntas, de forma atômica.
   * Retorna o registro da partida e as perguntas snapshot criadas.
   */
  createRun(
    input: CreateRunInput,
  ): Promise<{ run: RunRecord; questions: RunQuestionRecord[] }>;

  /** Busca uma partida pelo id, ou null se não existir. */
  findRun(runId: string): Promise<RunRecord | null>;

  /** Busca as perguntas snapshot de uma partida, ordenadas por posição. */
  findRunQuestions(runId: string): Promise<RunQuestionRecord[]>;

  /**
   * Registra uma resposta de forma idempotente: se já existe resposta para
   * (runId, runQuestionId), NÃO grava outra e retorna { created: false }.
   */
  recordResponse(
    input: RecordResponseInput,
  ): Promise<{ created: boolean; response: ResponseRecord }>;

  /** Lista as respostas de uma partida. */
  findResponses(runId: string): Promise<ResponseRecord[]>;

  /**
   * Finaliza a partida: grava status, fim, duração e cria/atualiza o placar.
   * Idempotente: finalizar uma partida já finalizada não altera o placar.
   */
  finalizeRun(input: FinalizeRunInput): Promise<RunScoreRecord>;

  /** Busca o placar de uma partida, ou null se ainda não finalizada. */
  findScore(runId: string): Promise<RunScoreRecord | null>;

  /**
   * Retorna o ranking de uma season (ou geral, se seasonId for null), já
   * ordenado por pontos desc, duração asc, runId asc. Limitado a `limit`.
   */
  ranking(
    gameId: string,
    seasonId: string | null,
    limit: number,
    quizId?: string | null,
  ): Promise<RankingEntry[]>;

  /**
   * Lista TODAS as partidas finalizadas de um jogo, para exportação (backup).
   * Ordenadas por pontos desc, duração asc — a mesma ordem do ranking.
   */
  exportAllRuns(gameId: string): Promise<RunExportRow[]>;

  /**
   * Apaga TODAS as partidas de um jogo (e, em cascata, respostas, snapshots e
   * placares). NÃO toca em quizzes nem perguntas. Retorna quantas foram apagadas.
   */
  deleteAllRuns(gameId: string): Promise<number>;
}