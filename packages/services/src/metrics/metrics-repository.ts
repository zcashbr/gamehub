/**
 * Contrato de leitura de métricas para o dashboard do admin.
 *
 * Métricas são agregações sobre partidas finalizadas. O MetricsService orquestra
 * o cálculo; a implementação (Prisma) faz as queries agregadas. Interface para
 * manter testável sem banco.
 */

/** Métricas gerais de um jogo. */
export interface GameMetrics {
  /** Total de partidas finalizadas. */
  totalRuns: number;
  /** Jogadores distintos (por nome). */
  uniquePlayers: number;
  /** Média de acertos por partida (0..total de perguntas). */
  avgCorrect: number;
  /** Duração média das partidas, em minutos. */
  avgDurationMin: number;
  /** Maior pontuação registrada. */
  bestScore: number;
  /** Nome do dono da melhor pontuação (ou null se não há partidas). */
  bestPlayer: string | null;
}

/** Dificuldade de uma pergunta: taxa de acerto observada. */
export interface QuestionDifficulty {
  prompt: string;
  /** Quantas vezes a pergunta foi respondida. */
  timesAnswered: number;
  /** Fração de acertos (0..1). */
  correctRate: number;
}

/** Dados brutos que o repositório fornece para o cálculo das métricas. */
export interface MetricsRawData {
  /** Uma entrada por partida finalizada. */
  runs: {
    playerName: string;
    points: number;
    durationMs: number;
    correct: number;
  }[];
  /** Uma entrada por pergunta-snapshot respondida, com acerto. */
  answeredQuestions: {
    prompt: string;
    isCorrect: boolean;
  }[];
}

export interface MetricsRepository {
  /** Coleta os dados brutos de partidas finalizadas de um jogo. */
  collectRawData(gameId: string): Promise<MetricsRawData>;
}