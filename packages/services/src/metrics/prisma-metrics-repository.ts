/**
 * Implementação Prisma do MetricsRepository.
 *
 * Coleta os dados brutos de partidas COMPLETED de um jogo. O cálculo das
 * métricas fica no MetricsService (lógica pura); aqui só buscamos os dados.
 */

import type { PrismaClient } from "@gamehub/data";
import type {
  MetricsRepository,
  MetricsRawData,
} from "./metrics-repository.js";

export class PrismaMetricsRepository implements MetricsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async collectRawData(gameId: string): Promise<MetricsRawData> {
    // Partidas finalizadas com seu placar.
    const scores = await this.prisma.runScore.findMany({
      where: { run: { gameId, status: "COMPLETED" } },
      include: { run: true },
    });

    const runs = scores.map((s) => ({
      playerName: s.run.playerName,
      points: s.points,
      durationMs: s.durationMs,
      correct: s.correct,
    }));

    // Respostas das partidas finalizadas, com o enunciado do snapshot e acerto.
    const responses = await this.prisma.response.findMany({
      where: { run: { gameId, status: "COMPLETED" } },
      include: { runQuestion: { select: { prompt: true } } },
    });

    const answeredQuestions = responses.map((r) => ({
      prompt: r.runQuestion.prompt,
      isCorrect: r.isCorrect,
    }));

    return { runs, answeredQuestions };
  }
}