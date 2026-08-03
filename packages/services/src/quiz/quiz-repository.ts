/**
 * Contrato de persistência de quizzes e perguntas (definição autorada).
 *
 * O QuizService depende desta interface, não do Prisma. Mesma filosofia do
 * RunRepository: trocável e testável sem banco.
 *
 * Distinção importante (definição vs. execução): aqui lidamos com a DEFINIÇÃO
 * editável (Quiz, Question, QuestionOption). A execução (partidas) fica no
 * RunRepository. Editar uma pergunta aqui não afeta partidas já jogadas.
 */

/** Uma opção de resposta persistida. */
export interface OptionRecord {
  id: string;
  text: string;
  isCorrect: boolean;
  position: number;
}

/** Uma pergunta persistida, com suas opções. */
export interface QuestionRecord {
  id: string;
  quizId: string;
  prompt: string;
  position: number;
  /** Sobrescreve a duração padrão do quiz; null usa o default. */
  timeSec: number | null;
  /** Sobrescreve os pontos padrão do quiz; null usa o default. */
  points: number | null;
  options: OptionRecord[];
}

/** Um quiz persistido (sem as perguntas; use findQuestions para elas). */
export interface QuizRecord {
  id: string;
  title: string;
  language: string;
  defaultTimeSec: number;
  defaultPoints: number;
  isActive: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  questionsPerRun: number;
}

/** Dados para criar/atualizar uma opção (sem id — ele é gerado/regerado). */
export interface OptionInput {
  text: string;
  isCorrect: boolean;
  position: number;
}

/** Dados para criar/atualizar uma pergunta com suas opções. */
export interface QuestionInput {
  prompt: string;
  position: number;
  timeSec: number | null;
  points: number | null;
  options: OptionInput[];
}

export interface CreateQuizInput {
  title: string;
  language: string;
  defaultTimeSec: number;
  defaultPoints: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  questionsPerRun: number;
}

export interface UpdateQuizInput {
  title?: string;
  language?: string;
  defaultTimeSec?: number;
  defaultPoints?: number;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  questionsPerRun?: number;
}

export interface QuizRepository {
  createQuiz(input: CreateQuizInput): Promise<QuizRecord>;

  findQuiz(quizId: string): Promise<QuizRecord | null>;

  listQuizzes(): Promise<QuizRecord[]>;

  /** Retorna o quiz marcado como ativo, ou null se nenhum estiver. */
  findActiveQuiz(): Promise<QuizRecord | null>;

  updateQuiz(quizId: string, input: UpdateQuizInput): Promise<QuizRecord>;

  /**
   * Marca um quiz como ativo e TODOS os outros como inativos, de forma atômica.
   * Garante o invariante "no máximo um quiz ativo".
   */
  setActiveQuiz(quizId: string): Promise<void>;

  deleteQuiz(quizId: string): Promise<void>;

  /** Lista as perguntas de um quiz, ordenadas por posição, com suas opções. */
  findQuestions(quizId: string): Promise<QuestionRecord[]>;

  /**
   * Substitui TODAS as perguntas de um quiz pelas fornecidas, de forma atômica
   * (apaga as antigas e insere as novas). Simplifica a edição: o serviço valida
   * o conjunto inteiro e o repositório o persiste de uma vez.
   */
  replaceQuestions(
    quizId: string,
    questions: QuestionInput[],
  ): Promise<QuestionRecord[]>;
}