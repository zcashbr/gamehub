import { describe, it, expect, beforeEach } from "vitest";
import { RunService } from "./run-service.js";
import { InMemoryRunRepository } from "../repositories/in-memory-run-repository.js";
import { ConflictError, NotFoundError, ValidationError } from "@gamehub/domain";
import type { PlayableQuestion } from "../repositories/types.js";

function sampleQuestions(): PlayableQuestion[] {
  return [
    {
      sourceQuestionId: "q1",
      prompt: "Capital do Brasil?",
      position: 0,
      timeSec: 20,
      points: 100,
      options: [
        { text: "Brasília", position: 0, isCorrect: true },
        { text: "Rio", position: 1, isCorrect: false },
      ],
    },
    {
      sourceQuestionId: "q2",
      prompt: "2+2?",
      position: 1,
      timeSec: 20,
      points: 200,
      options: [
        { text: "4", position: 0, isCorrect: true },
        { text: "5", position: 1, isCorrect: false },
      ],
    },
  ];
}

describe("RunService", () => {
  let repo: InMemoryRunRepository;
  let service: RunService;

  beforeEach(() => {
    repo = new InMemoryRunRepository();
    service = new RunService(repo);
  });

  function start(walletCaptureEnabled = false, wallet: string | null = null) {
    return service.startRun({
      gameId: "quiz",
      playerName: "  João  ",
      wallet,
      quizId: "quiz1",
      seasonId: null,
      questions: sampleQuestions(),
      walletCaptureEnabled,
    });
  }

  it("inicia uma partida e apara o nome do jogador", async () => {
    const { run, questions } = await start();
    expect(run.playerName).toBe("João");
    expect(run.status).toBe("IN_PROGRESS");
    expect(questions).toHaveLength(2);
  });

  it("ignora a carteira quando a captura está desabilitada", async () => {
    const { run } = await start(false, "zs1qualquercoisa");
    expect(run.wallet).toBeNull();
  });

  it("guarda a carteira aparada quando a captura está habilitada", async () => {
    const { run } = await start(true, "  zs1abc  ");
    expect(run.wallet).toBe("zs1abc");
  });

  it("rejeita nome vazio", async () => {
    await expect(
      service.startRun({
        gameId: "quiz",
        playerName: "   ",
        wallet: null,
        quizId: null,
        seasonId: null,
        questions: sampleQuestions(),
        walletCaptureEnabled: false,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it("rejeita partida sem perguntas", async () => {
    await expect(
      service.startRun({
        gameId: "quiz",
        playerName: "João",
        wallet: null,
        quizId: null,
        seasonId: null,
        questions: [],
        walletCaptureEnabled: false,
      }),
    ).rejects.toThrow(/ao menos uma pergunta/);
  });

  it("pontua resposta correta e não pontua a errada", async () => {
    const { run, questions } = await start();
    const r1 = await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 0, // correta
      answerMs: 3000,
    });
    expect(r1.isCorrect).toBe(true);
    expect(r1.pointsAwarded).toBe(100);

    const r2 = await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[1]!.id,
      chosenPosition: 1, // errada
      answerMs: 2000,
    });
    expect(r2.isCorrect).toBe(false);
    expect(r2.pointsAwarded).toBe(0);
  });

  it("trata resposta nula (tempo esgotado) como erro sem pontos", async () => {
    const { run, questions } = await start();
    const r = await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: null,
      answerMs: null,
    });
    expect(r.isCorrect).toBe(false);
    expect(r.pointsAwarded).toBe(0);
  });

  it("é idempotente: responder a mesma pergunta duas vezes não duplica", async () => {
    const { run, questions } = await start();
    await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 0,
      answerMs: 1000,
    });
    const second = await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 1, // tentativa de trocar a resposta
      answerMs: 5000,
    });
    expect(second.recorded).toBe(false);
    // Mantém a primeira resposta (correta), ignorando a segunda.
    expect(second.isCorrect).toBe(true);
    expect(second.pointsAwarded).toBe(100);
  });

  it("finaliza a partida e calcula o placar agregado", async () => {
    const { run, questions } = await start();
    await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 0, // +100
      answerMs: 3000,
    });
    await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[1]!.id,
      chosenPosition: 0, // +200
      answerMs: 2000,
    });
    const score = await service.finishRun(run.id, 45000);
    expect(score.points).toBe(300);
    expect(score.correct).toBe(2);
    expect(score.total).toBe(2);
    expect(score.durationMs).toBe(45000);
  });

  it("não permite responder após finalizar", async () => {
    const { run, questions } = await start();
    await service.finishRun(run.id, 1000);
    await expect(
      service.submitAnswer({
        runId: run.id,
        runQuestionId: questions[0]!.id,
        chosenPosition: 0,
        answerMs: 1000,
      }),
    ).rejects.toThrow(ConflictError);
  });

  it("finishRun é idempotente e retorna o mesmo placar", async () => {
    const { run, questions } = await start();
    await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 0,
      answerMs: 3000,
    });
    const first = await service.finishRun(run.id, 30000);
    const second = await service.finishRun(run.id, 99999);
    expect(second.points).toBe(first.points);
    // A duração persistida não muda na segunda finalização.
    expect(second.durationMs).toBe(first.durationMs);
  });

  it("submitAnswer em partida inexistente lança NotFound", async () => {
    await expect(
      service.submitAnswer({
        runId: "nao-existe",
        runQuestionId: "x",
        chosenPosition: 0,
        answerMs: 1000,
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it("monta o ranking ordenado por pontos e duração", async () => {
    // Três jogadores com placares diferentes.
    const players = [
      { name: "Ana", answer: 0, dur: 20000 }, // acerta as duas: 300 pts
      { name: "Bia", answer: 0, dur: 10000 }, // acerta as duas: 300 pts, mais rápida
      { name: "Léo", answer: 1, dur: 5000 }, // erra a 2ª: só 100 pts
    ];
    for (const p of players) {
      const { run, questions } = await service.startRun({
        gameId: "quiz",
        playerName: p.name,
        wallet: null,
        quizId: "quiz1",
        seasonId: null,
        questions: sampleQuestions(),
        walletCaptureEnabled: false,
      });
      await service.submitAnswer({
        runId: run.id,
        runQuestionId: questions[0]!.id,
        chosenPosition: 0,
        answerMs: 1000,
      });
      await service.submitAnswer({
        runId: run.id,
        runQuestionId: questions[1]!.id,
        chosenPosition: p.answer,
        answerMs: 1000,
      });
      await service.finishRun(run.id, p.dur);
    }

    const ranking = await service.getRanking("quiz");
    expect(ranking.map((r) => r.playerName)).toEqual(["Bia", "Ana", "Léo"]);
    expect(ranking[0]!.points).toBe(300);
    expect(ranking[2]!.points).toBe(100);
  });
});