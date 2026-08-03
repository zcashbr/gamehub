/**
 * Implementação em memória do QuizRepository, para testes de unidade do
 * QuizService sem banco. Também é referência viva do contrato.
 */

import type {
  QuizRepository,
  QuizRecord,
  QuestionRecord,
  CreateQuizInput,
  UpdateQuizInput,
  QuestionInput,
} from "./quiz-repository.js";

let counter = 0;
function id(prefix: string): string {
  counter += 1;
  return `${prefix}_${counter}`;
}

export class InMemoryQuizRepository implements QuizRepository {
  private quizzesById = new Map<string, QuizRecord>();
  private questionsByQuiz = new Map<string, QuestionRecord[]>();

  async createQuiz(input: CreateQuizInput): Promise<QuizRecord> {
    const quiz: QuizRecord = {
      id: id("quiz"),
      title: input.title,
      language: input.language,
      defaultTimeSec: input.defaultTimeSec,
      defaultPoints: input.defaultPoints,
      isActive: false,
      shuffleQuestions: input.shuffleQuestions,
      shuffleOptions: input.shuffleOptions,
      questionsPerRun: input.questionsPerRun,
    };
    this.quizzesById.set(quiz.id, quiz);
    this.questionsByQuiz.set(quiz.id, []);
    return { ...quiz };
  }

  async findQuiz(quizId: string): Promise<QuizRecord | null> {
    const quiz = this.quizzesById.get(quizId);
    return quiz ? { ...quiz } : null;
  }

  async listQuizzes(): Promise<QuizRecord[]> {
    return [...this.quizzesById.values()].map((q) => ({ ...q }));
  }

  async findActiveQuiz(): Promise<QuizRecord | null> {
    for (const quiz of this.quizzesById.values()) {
      if (quiz.isActive) return { ...quiz };
    }
    return null;
  }

  async updateQuiz(
    quizId: string,
    input: UpdateQuizInput,
  ): Promise<QuizRecord> {
    const quiz = this.quizzesById.get(quizId);
    if (!quiz) throw new Error("quiz não encontrado");
    if (input.title !== undefined) quiz.title = input.title;
    if (input.language !== undefined) quiz.language = input.language;
    if (input.defaultTimeSec !== undefined)
      quiz.defaultTimeSec = input.defaultTimeSec;
    if (input.defaultPoints !== undefined)
      quiz.defaultPoints = input.defaultPoints;
    if (input.shuffleQuestions !== undefined)
      quiz.shuffleQuestions = input.shuffleQuestions;
    if (input.shuffleOptions !== undefined)
      quiz.shuffleOptions = input.shuffleOptions;
    if (input.questionsPerRun !== undefined)
      quiz.questionsPerRun = input.questionsPerRun;
    return { ...quiz };
  }

  async setActiveQuiz(quizId: string): Promise<void> {
    for (const quiz of this.quizzesById.values()) {
      quiz.isActive = quiz.id === quizId;
    }
  }

  async deleteQuiz(quizId: string): Promise<void> {
    this.quizzesById.delete(quizId);
    this.questionsByQuiz.delete(quizId);
  }

  async findQuestions(quizId: string): Promise<QuestionRecord[]> {
    const list = this.questionsByQuiz.get(quizId) ?? [];
    return list
      .map((q) => ({ ...q, options: q.options.map((o) => ({ ...o })) }))
      .sort((a, b) => a.position - b.position);
  }

  async replaceQuestions(
    quizId: string,
    questions: QuestionInput[],
  ): Promise<QuestionRecord[]> {
    const records: QuestionRecord[] = questions.map((q) => ({
      id: id("question"),
      quizId,
      prompt: q.prompt,
      position: q.position,
      timeSec: q.timeSec,
      points: q.points,
      options: q.options.map((o) => ({
        id: id("option"),
        text: o.text,
        isCorrect: o.isCorrect,
        position: o.position,
      })),
    }));
    this.questionsByQuiz.set(quizId, records);
    return records.map((q) => ({ ...q, options: q.options.map((o) => ({ ...o })) }));
  }
}