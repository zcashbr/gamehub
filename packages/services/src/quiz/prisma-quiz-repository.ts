/**
 * Implementação Prisma do QuizRepository.
 *
 * Traduz entre os modelos Prisma e os tipos do repositório. setActiveQuiz e
 * replaceQuestions usam transações para preservar invariantes (no máximo um quiz
 * ativo; troca atômica do conjunto de perguntas).
 */

import type { PrismaClient, Prisma } from "@gamehub/data";
import type {
  QuizRepository,
  QuizRecord,
  QuestionRecord,
  CreateQuizInput,
  UpdateQuizInput,
  QuestionInput,
} from "./quiz-repository.js";

export class PrismaQuizRepository implements QuizRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createQuiz(input: CreateQuizInput): Promise<QuizRecord> {
    const quiz = await this.prisma.quiz.create({
      data: {
        title: input.title,
        language: input.language,
        defaultTimeSec: input.defaultTimeSec,
        defaultPoints: input.defaultPoints,
        shuffleQuestions: input.shuffleQuestions,
        shuffleOptions: input.shuffleOptions,
        questionsPerRun: input.questionsPerRun,
      },
    });
    return this.toQuizRecord(quiz);
  }

  async findQuiz(quizId: string): Promise<QuizRecord | null> {
    const quiz = await this.prisma.quiz.findUnique({ where: { id: quizId } });
    return quiz ? this.toQuizRecord(quiz) : null;
  }

  async listQuizzes(): Promise<QuizRecord[]> {
    const rows = await this.prisma.quiz.findMany({
      orderBy: { createdAt: "asc" },
    });
    return rows.map((q) => this.toQuizRecord(q));
  }

  async findActiveQuiz(): Promise<QuizRecord | null> {
    const quiz = await this.prisma.quiz.findFirst({
      where: { isActive: true },
    });
    return quiz ? this.toQuizRecord(quiz) : null;
  }

  async updateQuiz(
    quizId: string,
    input: UpdateQuizInput,
  ): Promise<QuizRecord> {
    const quiz = await this.prisma.quiz.update({
      where: { id: quizId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.language !== undefined ? { language: input.language } : {}),
        ...(input.defaultTimeSec !== undefined
          ? { defaultTimeSec: input.defaultTimeSec }
          : {}),
        ...(input.defaultPoints !== undefined
          ? { defaultPoints: input.defaultPoints }
          : {}),
        ...(input.shuffleQuestions !== undefined
          ? { shuffleQuestions: input.shuffleQuestions }
          : {}),
        ...(input.shuffleOptions !== undefined
          ? { shuffleOptions: input.shuffleOptions }
          : {}),
        ...(input.questionsPerRun !== undefined
          ? { questionsPerRun: input.questionsPerRun }
          : {}),
      },
    });
    return this.toQuizRecord(quiz);
  }

  async setActiveQuiz(quizId: string): Promise<void> {
    // Transação: desativa todos e ativa o escolhido, garantindo no máximo um ativo.
    await this.prisma.$transaction([
      this.prisma.quiz.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      }),
      this.prisma.quiz.update({
        where: { id: quizId },
        data: { isActive: true },
      }),
    ]);
  }

  async deleteQuiz(quizId: string): Promise<void> {
    await this.prisma.quiz.delete({ where: { id: quizId } });
  }

  async findQuestions(quizId: string): Promise<QuestionRecord[]> {
    const rows = await this.prisma.question.findMany({
      where: { quizId },
      orderBy: { position: "asc" },
      include: { options: { orderBy: { position: "asc" } } },
    });
    return rows.map((q) => this.toQuestionRecord(q));
  }

  async replaceQuestions(
    quizId: string,
    questions: QuestionInput[],
  ): Promise<QuestionRecord[]> {
    // Transação: apaga as perguntas antigas e insere as novas atomicamente.
    // As opções são criadas junto (nested create). Cascade cuida das opções
    // antigas ao deletar as perguntas.
    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.question.deleteMany({ where: { quizId } });
      for (const q of questions) {
        await tx.question.create({
          data: {
            quizId,
            prompt: q.prompt,
            position: q.position,
            timeSec: q.timeSec,
            points: q.points,
            options: {
              create: q.options.map((o) => ({
                text: o.text,
                isCorrect: o.isCorrect,
                position: o.position,
              })),
            },
          },
        });
      }
    });
    return this.findQuestions(quizId);
  }

  // --- tradutores ---

  private toQuizRecord(row: {
    id: string;
    title: string;
    language: string;
    defaultTimeSec: number;
    defaultPoints: number;
    isActive: boolean;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    questionsPerRun: number;
  }): QuizRecord {
    return {
      id: row.id,
      title: row.title,
      language: row.language,
      defaultTimeSec: row.defaultTimeSec,
      defaultPoints: row.defaultPoints,
      isActive: row.isActive,
      shuffleQuestions: row.shuffleQuestions,
      shuffleOptions: row.shuffleOptions,
      questionsPerRun: row.questionsPerRun,
    };
  }

  private toQuestionRecord(row: {
    id: string;
    quizId: string;
    prompt: string;
    position: number;
    timeSec: number | null;
    points: number | null;
    options: {
      id: string;
      text: string;
      isCorrect: boolean;
      position: number;
    }[];
  }): QuestionRecord {
    return {
      id: row.id,
      quizId: row.quizId,
      prompt: row.prompt,
      position: row.position,
      timeSec: row.timeSec,
      points: row.points,
      options: row.options.map((o) => ({
        id: o.id,
        text: o.text,
        isCorrect: o.isCorrect,
        position: o.position,
      })),
    };
  }
}