import { describe, it, expect } from "vitest";
import { scoreRun, compareRankedRuns, type RankableRun } from "./scoring.js";

describe("scoreRun", () => {
  it("soma pontos apenas das respostas corretas", () => {
    const result = scoreRun([
      { points: 100, isCorrect: true, answerMs: 2000 },
      { points: 100, isCorrect: false, answerMs: 3000 },
      { points: 200, isCorrect: true, answerMs: 1500 },
    ]);
    expect(result.points).toBe(300);
    expect(result.correct).toBe(2);
    expect(result.total).toBe(3);
  });

  it("usa a duração total medida quando fornecida", () => {
    const result = scoreRun(
      [{ points: 100, isCorrect: true, answerMs: 2000 }],
      45000,
    );
    expect(result.durationMs).toBe(45000);
  });

  it("soma os tempos individuais quando não há duração total", () => {
    const result = scoreRun([
      { points: 100, isCorrect: true, answerMs: 2000 },
      { points: 100, isCorrect: true, answerMs: 3000 },
    ]);
    expect(result.durationMs).toBe(5000);
  });

  it("trata resposta não dada (answerMs null) como zero tempo e zero ponto", () => {
    const result = scoreRun([
      { points: 100, isCorrect: false, answerMs: null },
    ]);
    expect(result.points).toBe(0);
    expect(result.correct).toBe(0);
    expect(result.durationMs).toBe(0);
  });

  it("é determinístico: mesmas respostas, mesmo resultado", () => {
    const answers = [
      { points: 50, isCorrect: true, answerMs: 1000 },
      { points: 50, isCorrect: false, answerMs: 1200 },
    ];
    expect(scoreRun(answers)).toEqual(scoreRun(answers));
  });
});

describe("compareRankedRuns", () => {
  it("ordena por pontos decrescente", () => {
    const runs: RankableRun[] = [
      { id: "a", points: 100, durationMs: 5000 },
      { id: "b", points: 300, durationMs: 8000 },
      { id: "c", points: 200, durationMs: 3000 },
    ];
    const sorted = [...runs].sort(compareRankedRuns).map((r) => r.id);
    expect(sorted).toEqual(["b", "c", "a"]);
  });

  it("desempata por menor duração quando os pontos são iguais", () => {
    const runs: RankableRun[] = [
      { id: "lento", points: 100, durationMs: 9000 },
      { id: "rapido", points: 100, durationMs: 4000 },
    ];
    const sorted = [...runs].sort(compareRankedRuns).map((r) => r.id);
    expect(sorted).toEqual(["rapido", "lento"]);
  });

  it("desempate final estável por id quando pontos e duração são iguais", () => {
    const runs: RankableRun[] = [
      { id: "zzz", points: 100, durationMs: 5000 },
      { id: "aaa", points: 100, durationMs: 5000 },
    ];
    const sorted = [...runs].sort(compareRankedRuns).map((r) => r.id);
    expect(sorted).toEqual(["aaa", "zzz"]);
  });
});