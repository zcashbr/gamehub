/**
 * Testes de integração da PrismaRunRepository contra o SQLite real (dev.db).
 *
 * IMPORTANTE: estes testes LIMPAM as tabelas de PARTIDA antes de cada caso
 * (response, run_score, run_question, game_run). NÃO tocam em quiz/question, para
 * preservar perguntas cadastradas. Ainda assim, rode-os ciente de que partidas
 * de teste e reais compartilham o banco.
 *
 * Para apontar a um banco separado, defina DATABASE_URL antes de rodar, ex.:
 *   set DATABASE_URL=file:./test.db && npm test   (Windows CMD)
 * e rode as migrations nesse banco antes.
 *
 * Estes testes provam que a implementação Prisma se comporta como o mock:
 * mesmo fluxo, mesmos resultados.
 */

import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { getPrisma, disconnectPrisma } from "@gamehub/data";
import { PrismaRunRepository } from "./prisma-run-repository.js";
import { RunService } from "../run/run-service.js";
import type { PlayableQuestion } from "./types.js";

const prisma = getPrisma();
const repo = new PrismaRunRepository(prisma);
const service = new RunService(repo);

function sampleQuestions(): PlayableQuestion[] {
  return [
    {
      sourceQuestionId: null,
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
      sourceQuestionId: null,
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

// Limpa apenas as tabelas de PARTIDA, na ordem que respeita as foreign keys.
async function cleanRunTables(): Promise<void> {
  await prisma.response.deleteMany();
  await prisma.runScore.deleteMany();
  await prisma.runQuestion.deleteMany();
  await prisma.gameRun.deleteMany();
}

beforeEach(async () => {
  await cleanRunTables();
});

afterAll(async () => {
  await cleanRunTables();
  await disconnectPrisma();
});

describe("PrismaRunRepository (integração)", () => {
  it("cria uma partida com snapshot de perguntas persistido", async () => {
    const { run, questions } = await service.startRun({
      gameId: "quiz",
      playerName: "Ana",
      wallet: null,
      quizId: null,
      seasonId: null,
      questions: sampleQuestions(),
      walletCaptureEnabled: false,
    });

    expect(run.id).toBeTruthy();
    expect(run.status).toBe("IN_PROGRESS");
    expect(questions).toHaveLength(2);

    // Confirma persistência real relendo do banco.
    const reread = await repo.findRunQuestions(run.id);
    expect(reread).toHaveLength(2);
    expect(reread[0]!.options).toHaveLength(2);
    expect(reread[0]!.options[0]!.text).toBe("Brasília");
  });

  it("persiste a carteira quando a captura está habilitada", async () => {
    const { run } = await service.startRun({
      gameId: "quiz",
      playerName: "Bia",
      wallet: "  zs1exemplo  ",
      quizId: null,
      seasonId: null,
      questions: sampleQuestions(),
      walletCaptureEnabled: true,
    });
    const reread = await repo.findRun(run.id);
    expect(reread?.wallet).toBe("zs1exemplo");
  });

  it("registra resposta de forma idempotente (unique constraint)", async () => {
    const { run, questions } = await service.startRun({
      gameId: "quiz",
      playerName: "Léo",
      wallet: null,
      quizId: null,
      seasonId: null,
      questions: sampleQuestions(),
      walletCaptureEnabled: false,
    });

    const first = await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 0,
      answerMs: 3000,
    });
    expect(first.recorded).toBe(true);
    expect(first.isCorrect).toBe(true);

    // Segunda tentativa na mesma pergunta: não duplica, mantém a primeira.
    const second = await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 1,
      answerMs: 9000,
    });
    expect(second.recorded).toBe(false);
    expect(second.isCorrect).toBe(true);

    const responses = await repo.findResponses(run.id);
    expect(responses).toHaveLength(1);
  });

  it("finaliza a partida e persiste o placar", async () => {
    const { run, questions } = await service.startRun({
      gameId: "quiz",
      playerName: "Ana",
      wallet: null,
      quizId: null,
      seasonId: null,
      questions: sampleQuestions(),
      walletCaptureEnabled: false,
    });
    await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 0,
      answerMs: 3000,
    });
    await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[1]!.id,
      chosenPosition: 0,
      answerMs: 2000,
    });

    const score = await service.finishRun(run.id, 40000);
    expect(score.points).toBe(300);
    expect(score.correct).toBe(2);
    expect(score.durationMs).toBe(40000);

    const persisted = await repo.findScore(run.id);
    expect(persisted?.points).toBe(300);

    const reread = await repo.findRun(run.id);
    expect(reread?.status).toBe("COMPLETED");
    expect(reread?.durationMs).toBe(40000);
  });

  it("finalização é idempotente: segunda chamada não altera o placar", async () => {
    const { run, questions } = await service.startRun({
      gameId: "quiz",
      playerName: "Ana",
      wallet: null,
      quizId: null,
      seasonId: null,
      questions: sampleQuestions(),
      walletCaptureEnabled: false,
    });
    await service.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 0,
      answerMs: 3000,
    });

    const first = await service.finishRun(run.id, 30000);
    const second = await service.finishRun(run.id, 99999);
    expect(second.points).toBe(first.points);
    expect(second.durationMs).toBe(first.durationMs);
    expect(second.durationMs).toBe(30000);
  });

  it("monta o ranking ordenado por pontos desc e duração asc", async () => {
    const players = [
      { name: "Ana", secondAnswer: 0, dur: 20000 }, // 300 pts
      { name: "Bia", secondAnswer: 0, dur: 10000 }, // 300 pts, mais rápida
      { name: "Léo", secondAnswer: 1, dur: 5000 }, // 100 pts (erra a 2ª)
    ];

    for (const p of players) {
      const { run, questions } = await service.startRun({
        gameId: "quiz",
        playerName: p.name,
        wallet: null,
        quizId: null,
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
        chosenPosition: p.secondAnswer,
        answerMs: 1000,
      });
      await service.finishRun(run.id, p.dur);
    }

    const ranking = await service.getRanking("quiz");
    expect(ranking.map((r) => r.playerName)).toEqual(["Bia", "Ana", "Léo"]);
    expect(ranking[0]!.points).toBe(300);
    expect(ranking[0]!.durationMs).toBe(10000);
    expect(ranking[2]!.points).toBe(100);
  });
});