import { describe, it, expect } from "vitest";
import { MetricsService } from "./metrics-service.js";
import { InMemoryMetricsRepository } from "./in-memory-metrics-repository.js";
import type { MetricsRawData } from "./metrics-repository.js";

function service(data: MetricsRawData) {
  return new MetricsService(new InMemoryMetricsRepository(data));
}

describe("MetricsService", () => {
  it("retorna zeros quando não há partidas", async () => {
    const { metrics, hardestQuestions } = await service({
      runs: [],
      answeredQuestions: [],
    }).getDashboard("quiz");

    expect(metrics.totalRuns).toBe(0);
    expect(metrics.uniquePlayers).toBe(0);
    expect(metrics.avgCorrect).toBe(0);
    expect(metrics.avgDurationMin).toBe(0);
    expect(metrics.bestScore).toBe(0);
    expect(metrics.bestPlayer).toBeNull();
    expect(hardestQuestions).toEqual([]);
  });

  it("calcula métricas agregadas corretamente", async () => {
    const { metrics } = await service({
      runs: [
        { playerName: "Ana", points: 300, durationMs: 120000, correct: 3 },
        { playerName: "Bia", points: 200, durationMs: 60000, correct: 2 },
        { playerName: "Ana", points: 100, durationMs: 180000, correct: 1 },
      ],
      answeredQuestions: [],
    }).getDashboard("quiz");

    expect(metrics.totalRuns).toBe(3);
    // "Ana" aparece 2x mas conta como 1 jogador único.
    expect(metrics.uniquePlayers).toBe(2);
    // Média de acertos: (3+2+1)/3 = 2.0
    expect(metrics.avgCorrect).toBe(2);
    // Duração média: (120000+60000+180000)/3 = 120000ms = 2.0 min
    expect(metrics.avgDurationMin).toBe(2);
    expect(metrics.bestScore).toBe(300);
    expect(metrics.bestPlayer).toBe("Ana");
  });

  it("conta jogadores únicos ignorando caixa e espaços", async () => {
    const { metrics } = await service({
      runs: [
        { playerName: "João", points: 100, durationMs: 60000, correct: 1 },
        { playerName: "  joão ", points: 200, durationMs: 60000, correct: 2 },
        { playerName: "JOÃO", points: 150, durationMs: 60000, correct: 1 },
      ],
      answeredQuestions: [],
    }).getDashboard("quiz");
    expect(metrics.uniquePlayers).toBe(1);
  });

  it("calcula dificuldade por pergunta e ordena da mais difícil", async () => {
    const { hardestQuestions } = await service({
      runs: [],
      answeredQuestions: [
        // "Difícil": 1 de 3 acertos = 0.33
        { prompt: "Difícil", isCorrect: true },
        { prompt: "Difícil", isCorrect: false },
        { prompt: "Difícil", isCorrect: false },
        // "Fácil": 2 de 2 acertos = 1.0
        { prompt: "Fácil", isCorrect: true },
        { prompt: "Fácil", isCorrect: true },
        // "Média": 1 de 2 = 0.5
        { prompt: "Média", isCorrect: true },
        { prompt: "Média", isCorrect: false },
      ],
    }).getDashboard("quiz");

    expect(hardestQuestions.map((q) => q.prompt)).toEqual([
      "Difícil",
      "Média",
      "Fácil",
    ]);
    expect(hardestQuestions[0]!.correctRate).toBe(0.33);
    expect(hardestQuestions[0]!.timesAnswered).toBe(3);
    expect(hardestQuestions[2]!.correctRate).toBe(1);
  });

  it("limita a quantidade de perguntas difíceis retornadas", async () => {
    const answeredQuestions = Array.from({ length: 10 }, (_, i) => ({
      prompt: `P${i}`,
      isCorrect: false,
    }));
    const { hardestQuestions } = await service({
      runs: [],
      answeredQuestions,
    }).getDashboard("quiz", 3);
    expect(hardestQuestions).toHaveLength(3);
  });
});