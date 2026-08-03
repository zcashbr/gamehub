/**
 * Tipos das entidades manipuladas pelos repositórios.
 *
 * São representações simples (POJOs) das linhas do banco, independentes do
 * Prisma. Os serviços trabalham com estes tipos; a implementação Prisma traduz
 * de/para os modelos gerados. Isso mantém os serviços desacoplados do ORM.
 */

import type { RunStatus } from "@gamehub/domain";

/** Uma pergunta pronta para ser jogada (snapshot resolvido do quiz). */
export interface PlayableQuestion {
  /** Id da pergunta de origem (para rastreio; pode ser null em testes). */
  sourceQuestionId: string | null;
  prompt: string;
  position: number;
  timeSec: number;
  points: number;
  options: PlayableOption[];
}

export interface PlayableOption {
  text: string;
  position: number;
  isCorrect: boolean;
}

/** Uma partida persistida. */
export interface RunRecord {
  id: string;
  gameId: string;
  playerName: string;
  wallet: string | null;
  status: RunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  durationMs: number | null;
  quizId: string | null;
  seasonId: string | null;
}

/** Snapshot imutável de uma pergunta dentro de uma partida. */
export interface RunQuestionRecord {
  id: string;
  runId: string;
  sourceQuestionId: string | null;
  prompt: string;
  position: number;
  timeSec: number;
  points: number;
  /** Opções serializadas (texto + correta), na ordem de exibição. */
  options: PlayableOption[];
}

/** Resposta de um jogador a uma pergunta da partida. */
export interface ResponseRecord {
  id: string;
  runId: string;
  runQuestionId: string;
  chosenPosition: number | null;
  isCorrect: boolean;
  answerMs: number | null;
  pointsAwarded: number;
}

/** Placar agregado de uma partida (a linha do ranking). */
export interface RunScoreRecord {
  id: string;
  runId: string;
  points: number;
  durationMs: number;
  correct: number;
}

/** Uma linha do ranking, com o nome do jogador para exibição. */
export interface RankingEntry {
  runId: string;
  playerName: string;
  points: number;
  durationMs: number;
  correct: number;
}

/** Uma linha de exportação de partida (para backup CSV antes de limpar). */
export interface RunExportRow {
  runId: string;
  playerName: string;
  wallet: string | null;
  points: number;
  correct: number;
  durationMs: number;
  startedAt: Date;
  finishedAt: Date | null;
  status: RunStatus;
}