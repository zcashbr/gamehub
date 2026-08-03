/**
 * QuizService — gestão da definição de quizzes e perguntas.
 *
 * Orquestra a validação de domínio (@gamehub/domain) e a persistência
 * (QuizRepository). Toda escrita passa pela validação ANTES de tocar o banco —
 * inclusive quando a origem for o import por Markdown (lote futuro).
 *
 * Também é a ponte para o jogo: getPlayableQuestions converte perguntas
 * persistidas no formato que o RunService consome (PlayableQuestion), aplicando
 * os defaults do quiz onde a pergunta não sobrescreve.
 */

import {
  validateQuiz,
  validateQuestion,
  parseQuestionsMarkdown,
  shuffle,
  NotFoundError,
  ValidationError,
} from "@gamehub/domain";
import type {
  QuizRepository,
  QuizRecord,
  QuestionRecord,
  QuestionInput,
} from "./quiz-repository.js";
import type { PlayableQuestion } from "../repositories/types.js";

export interface CreateQuizRequest {
  title: string;
  language?: string;
  defaultTimeSec?: number;
  defaultPoints?: number;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  questionsPerRun?: number;
}

/** Forma de pergunta aceita na escrita (a validação de domínio a confere). */
export interface QuestionRequest {
  prompt: string;
  timeSec?: number | null;
  points?: number | null;
  options: { text: string; isCorrect: boolean }[];
}

export class QuizService {
  constructor(private readonly quizzes: QuizRepository) {}

  /** Cria um quiz (sem perguntas). Valida título, idioma e defaults. */
  async createQuiz(request: CreateQuizRequest): Promise<QuizRecord> {
    const validated = validateQuiz({
      title: request.title,
      language: request.language,
      defaultTimeSec: request.defaultTimeSec,
      defaultPoints: request.defaultPoints,
    });
    return this.quizzes.createQuiz({
      title: validated.title,
      language: validated.language,
      defaultTimeSec: validated.defaultTimeSec,
      defaultPoints: validated.defaultPoints,
      shuffleQuestions: request.shuffleQuestions ?? true,
      shuffleOptions: request.shuffleOptions ?? true,
      questionsPerRun: request.questionsPerRun ?? 0,
    });
  }

  /**
   * Importa perguntas a partir de texto Markdown. Faz o parse (domínio), valida
   * cada pergunta e SUBSTITUI as perguntas do quiz. Retorna as perguntas
   * persistidas. Erros de sintaxe ou de regra viram ValidationError com mensagem
   * clara para exibir no preview do admin.
   */
  async importFromMarkdown(
    quizId: string,
    markdown: string,
  ): Promise<QuestionRecord[]> {
    await this.getQuiz(quizId);
    const { questions } = parseQuestionsMarkdown(markdown);
    // Reusa setQuestions, que valida cada pergunta pela regra de domínio.
    return this.setQuestions(
      quizId,
      questions.map((q) => ({
        prompt: q.prompt,
        timeSec: q.timeSec ?? null,
        points: q.points ?? null,
        options: q.options,
      })),
    );
  }

  /** Atualiza configurações de um quiz (shuffles, perguntas por partida). */
  async updateQuizSettings(
    quizId: string,
    settings: {
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
      questionsPerRun?: number;
    },
  ): Promise<QuizRecord> {
    await this.getQuiz(quizId);
    const clean: {
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
      questionsPerRun?: number;
    } = {};
    if (settings.shuffleQuestions !== undefined)
      clean.shuffleQuestions = settings.shuffleQuestions;
    if (settings.shuffleOptions !== undefined)
      clean.shuffleOptions = settings.shuffleOptions;
    if (settings.questionsPerRun !== undefined) {
      // Nunca negativo; 0 = todas.
      clean.questionsPerRun = Math.max(0, Math.floor(settings.questionsPerRun));
    }
    return this.quizzes.updateQuiz(quizId, clean);
  }

  async getQuiz(quizId: string): Promise<QuizRecord> {
    const quiz = await this.quizzes.findQuiz(quizId);
    if (!quiz) throw new NotFoundError("Quiz");
    return quiz;
  }

  async listQuizzes(): Promise<QuizRecord[]> {
    return this.quizzes.listQuizzes();
  }

  /** Retorna o quiz ativo, ou null se nenhum estiver marcado. */
  async getActiveQuiz(): Promise<QuizRecord | null> {
    return this.quizzes.findActiveQuiz();
  }

  /** Marca um quiz como ativo (e os demais como inativos). */
  async activateQuiz(quizId: string): Promise<void> {
    await this.getQuiz(quizId); // garante que existe
    await this.quizzes.setActiveQuiz(quizId);
  }

  async deleteQuiz(quizId: string): Promise<void> {
    await this.getQuiz(quizId);
    await this.quizzes.deleteQuiz(quizId);
  }

  /**
   * Substitui todas as perguntas de um quiz. Valida cada pergunta (2–4 opções,
   * exatamente uma correta) e garante posições únicas e sequenciais antes de
   * persistir. Operação atômica no repositório.
   */
  async setQuestions(
    quizId: string,
    questions: QuestionRequest[],
  ): Promise<QuestionRecord[]> {
    await this.getQuiz(quizId);

    if (!Array.isArray(questions) || questions.length === 0) {
      throw new ValidationError("O quiz precisa de ao menos uma pergunta");
    }

    // Valida cada pergunta pela regra de domínio e monta o input de persistência,
    // atribuindo posições sequenciais (0, 1, 2...) na ordem recebida.
    const toPersist: QuestionInput[] = questions.map((q, index) => {
      const validated = validateQuestion({
        prompt: q.prompt,
        timeSec: q.timeSec ?? null,
        points: q.points ?? null,
        options: q.options,
      });
      return {
        prompt: validated.prompt,
        position: index,
        timeSec: validated.timeSec,
        points: validated.points,
        options: validated.options.map((o, optIndex) => ({
          text: o.text,
          isCorrect: o.isCorrect,
          position: optIndex,
        })),
      };
    });

    return this.quizzes.replaceQuestions(quizId, toPersist);
  }

  async getQuestions(quizId: string): Promise<QuestionRecord[]> {
    await this.getQuiz(quizId);
    return this.quizzes.findQuestions(quizId);
  }

  /**
   * Converte as perguntas persistidas de um quiz em PlayableQuestion, aplicando
   * os defaults do quiz e o EMBARALHAMENTO configurado (perguntas e/ou opções).
   * É o que o RunService recebe ao iniciar uma partida.
   *
   * O embaralhamento acontece a cada chamada, então cada partida recebe uma
   * ordem diferente. As `position` são reatribuídas após embaralhar, para que a
   * ordem exibida seja consistente e a opção correta continue marcada.
   */
  async getPlayableQuestions(quizId: string): Promise<PlayableQuestion[]> {
    const quiz = await this.getQuiz(quizId);
    const questions = await this.quizzes.findQuestions(quizId);
    if (questions.length === 0) {
      throw new ValidationError("Este quiz não tem perguntas");
    }

    // Ordem das perguntas: embaralhada ou pela posição original.
    const orderedAll = quiz.shuffleQuestions
      ? shuffle(questions)
      : [...questions].sort((a, b) => a.position - b.position);

    // Sorteio de subconjunto: se questionsPerRun > 0 e menor que o total, joga
    // só as primeiras N (já embaralhadas). Assim um banco de 100 perguntas pode
    // render partidas de 30 sem repetição dentro da mesma partida.
    const limit = quiz.questionsPerRun;
    const ordered =
      limit && limit > 0 && limit < orderedAll.length
        ? orderedAll.slice(0, limit)
        : orderedAll;

    return ordered.map((q, qIndex) => {
      // Opções: embaralhadas ou pela posição original.
      const baseOptions = [...q.options].sort(
        (a, b) => a.position - b.position,
      );
      const orderedOptions = quiz.shuffleOptions
        ? shuffle(baseOptions)
        : baseOptions;

      return {
        sourceQuestionId: q.id,
        prompt: q.prompt,
        // Reatribui a posição da pergunta conforme a ordem final.
        position: qIndex,
        timeSec: q.timeSec ?? quiz.defaultTimeSec,
        points: q.points ?? quiz.defaultPoints,
        // Reatribui a posição de cada opção conforme a ordem final; isCorrect
        // acompanha a opção, então a resposta certa continua correta.
        options: orderedOptions.map((o, oIndex) => ({
          text: o.text,
          position: oIndex,
          isCorrect: o.isCorrect,
        })),
      };
    });
  }
}