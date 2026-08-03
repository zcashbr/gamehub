/**
 * MetricsService — calcula as métricas do dashboard do admin.
 *
 * A lógica de agregação (médias, contagens, taxa de acerto) fica aqui, como
 * função pura sobre os dados brutos que o repositório coleta. Assim ela é
 * testável sem banco e o cálculo é determinístico.
 */

import type {
  MetricsRepository,
  GameMetrics,
  QuestionDifficulty,
} from "./metrics-repository.js";

export interface DashboardData {
  metrics: GameMetrics;
  /** Perguntas mais difíceis (menor taxa de acerto) primeiro. */
  hardestQuestions: QuestionDifficulty[];
}

export class MetricsService {
  constructor(private readonly repo: MetricsRepository) {}

  async getDashboard(
    gameId: string,
    hardestLimit = 5,
  ): Promise<DashboardData> {
    const raw = await this.repo.collectRawData(gameId);

    const totalRuns = raw.runs.length;

    // Jogadores únicos por nome (case-insensitive, aparado).
    const names = new Set(
      raw.runs.map((r) => r.playerName.trim().toLowerCase()),
    );
    const uniquePlayers = names.size;

    // Médias — guardas contra divisão por zero.
    const avgCorrect =
      totalRuns === 0
        ? 0
        : round(raw.runs.reduce((s, r) => s + r.correct, 0) / totalRuns, 1);

    const avgDurationMin =
      totalRuns === 0
        ? 0
        : round(
            raw.runs.reduce((s, r) => s + r.durationMs, 0) /
              totalRuns /
              60000,
            1,
          );

    // Melhor pontuação e seu dono.
    let bestScore = 0;
    let bestPlayer: string | null = null;
    for (const r of raw.runs) {
      if (r.points > bestScore || bestPlayer === null) {
        bestScore = r.points;
        bestPlayer = r.playerName;
      }
    }
    if (totalRuns === 0) {
      bestScore = 0;
      bestPlayer = null;
    }

    const metrics: GameMetrics = {
      totalRuns,
      uniquePlayers,
      avgCorrect,
      avgDurationMin,
      bestScore,
      bestPlayer,
    };

    // Dificuldade por pergunta: agrupa por enunciado e calcula taxa de acerto.
    const byPrompt = new Map<
      string,
      { total: number; correct: number }
    >();
    for (const a of raw.answeredQuestions) {
      const entry = byPrompt.get(a.prompt) ?? { total: 0, correct: 0 };
      entry.total += 1;
      if (a.isCorrect) entry.correct += 1;
      byPrompt.set(a.prompt, entry);
    }

    const hardestQuestions: QuestionDifficulty[] = [...byPrompt.entries()]
      .map(([prompt, { total, correct }]) => ({
        prompt,
        timesAnswered: total,
        correctRate: total === 0 ? 0 : round(correct / total, 2),
      }))
      // Mais difíceis (menor taxa) primeiro; desempata por mais respondidas.
      .sort(
        (a, b) =>
          a.correctRate - b.correctRate ||
          b.timesAnswered - a.timesAnswered,
      )
      .slice(0, hardestLimit);

    return { metrics, hardestQuestions };
  }
}

/** Arredonda para N casas decimais de forma estável. */
function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}