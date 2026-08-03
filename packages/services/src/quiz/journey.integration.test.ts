/**
 * Teste de integração da JORNADA COMPLETA no SQLite real.
 *
 * Prova que as duas metades do cérebro do jogo funcionam juntas contra o banco:
 *   QuizService (cadastro) → RunService (partida) → ranking.
 *
 * Limpa tabelas de partida E de definição (quiz/question) antes de cada caso,
 * pois este teste cria seus próprios quizzes. Se você tiver perguntas reais no
 * dev.db, elas serão apagadas ao rodar. (Ver aviso no guia do lote.)
 */

import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { getPrisma, disconnectPrisma } from "@gamehub/data";
import { PrismaQuizRepository } from "./prisma-quiz-repository.js";
import { PrismaRunRepository } from "../repositories/prisma-run-repository.js";
import { QuizService } from "./quiz-service.js";
import { RunService } from "../run/run-service.js";

const prisma = getPrisma();
const quizService = new QuizService(new PrismaQuizRepository(prisma));
const runService = new RunService(new PrismaRunRepository(prisma));

async function cleanAll(): Promise<void> {
  await prisma.response.deleteMany();
  await prisma.runScore.deleteMany();
  await prisma.runQuestion.deleteMany();
  await prisma.gameRun.deleteMany();
  await prisma.questionOption.deleteMany();
  await prisma.question.deleteMany();
  await prisma.quiz.deleteMany();
}

beforeEach(async () => {
  await cleanAll();
});

afterAll(async () => {
  await cleanAll();
  await disconnectPrisma();
});

describe("Jornada completa (integração)", () => {
  it("cadastra quiz e perguntas, joga uma partida e aparece no ranking", async () => {
    // 1. Admin cria o quiz e cadastra perguntas.
    // Shuffle desligado: este teste verifica o placar respondendo em posições
    // fixas, então precisa de ordem determinística. O embaralhamento em si é
    // coberto pelos testes do quiz-service.
    const quiz = await quizService.createQuiz({
      title: "Quiz do Evento",
      defaultTimeSec: 25,
      defaultPoints: 100,
      shuffleQuestions: false,
      shuffleOptions: false,
    });
    await quizService.setQuestions(quiz.id, [
      {
        prompt: "Capital do Brasil?",
        options: [
          { text: "Brasília", isCorrect: true },
          { text: "Rio", isCorrect: false },
          { text: "São Paulo", isCorrect: false },
        ],
      },
      {
        prompt: "2 + 2?",
        points: 200,
        options: [
          { text: "4", isCorrect: true },
          { text: "5", isCorrect: false },
        ],
      },
    ]);
    await quizService.activateQuiz(quiz.id);

    // 2. Uma partida começa: pega as perguntas jogáveis do quiz ativo.
    const active = await quizService.getActiveQuiz();
    expect(active?.id).toBe(quiz.id);

    const playable = await quizService.getPlayableQuestions(quiz.id);
    expect(playable).toHaveLength(2);
    // A pergunta 1 herda o default do quiz (25s); a 2 herda 25s mas sobrescreve pontos.
    expect(playable[0]!.timeSec).toBe(25);
    expect(playable[0]!.points).toBe(100);
    expect(playable[1]!.points).toBe(200);

    // 3. Jogador inicia a partida e responde.
    const { run, questions } = await runService.startRun({
      gameId: "quiz",
      playerName: "Ana",
      wallet: null,
      quizId: quiz.id,
      seasonId: null,
      questions: playable,
      walletCaptureEnabled: false,
    });

    // Responde a primeira certa (Brasília, posição 0).
    await runService.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 0,
      answerMs: 4000,
    });
    // Responde a segunda certa (4, posição 0).
    await runService.submitAnswer({
      runId: run.id,
      runQuestionId: questions[1]!.id,
      chosenPosition: 0,
      answerMs: 3000,
    });

    // 4. Finaliza e confere o placar: 100 + 200 = 300.
    const score = await runService.finishRun(run.id, 30000);
    expect(score.points).toBe(300);
    expect(score.correct).toBe(2);

    // 5. Aparece no ranking.
    const ranking = await runService.getRanking("quiz");
    expect(ranking).toHaveLength(1);
    expect(ranking[0]!.playerName).toBe("Ana");
    expect(ranking[0]!.points).toBe(300);
  });

  it("editar perguntas do quiz não altera partidas já jogadas", async () => {
    // Cria quiz com uma pergunta e joga.
    const quiz = await quizService.createQuiz({
      title: "Q",
      shuffleQuestions: false,
      shuffleOptions: false,
    });
    await quizService.setQuestions(quiz.id, [
      {
        prompt: "Pergunta original",
        options: [
          { text: "Certa", isCorrect: true },
          { text: "Errada", isCorrect: false },
        ],
      },
    ]);
    const playable = await quizService.getPlayableQuestions(quiz.id);
    const { run, questions } = await runService.startRun({
      gameId: "quiz",
      playerName: "Bia",
      wallet: null,
      quizId: quiz.id,
      seasonId: null,
      questions: playable,
      walletCaptureEnabled: false,
    });
    await runService.submitAnswer({
      runId: run.id,
      runQuestionId: questions[0]!.id,
      chosenPosition: 0,
      answerMs: 2000,
    });
    await runService.finishRun(run.id, 10000);

    // Agora o admin TROCA as perguntas do quiz.
    await quizService.setQuestions(quiz.id, [
      {
        prompt: "Pergunta totalmente nova",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      },
    ]);

    // O snapshot da partida preserva a pergunta ORIGINAL.
    const runRepo = new PrismaRunRepository(prisma);
    const runQuestions = await runRepo.findRunQuestions(run.id);
    expect(runQuestions[0]!.prompt).toBe("Pergunta original");

    // E o ranking da Bia continua intacto.
    const ranking = await runService.getRanking("quiz");
    expect(ranking[0]!.playerName).toBe("Bia");
    expect(ranking[0]!.points).toBe(100);
  });
});