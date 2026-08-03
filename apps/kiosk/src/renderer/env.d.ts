/// <reference types="vite/client" />

// Tipos da ponte window.gamehub. Espelham o preload.

interface IpcOk<T> { ok: true; data: T }
interface IpcErr { ok: false; error: { code: string; message: string } }
type IpcResult<T> = IpcOk<T> | IpcErr;

interface RankingEntryDto {
  runId: string; playerName: string; points: number; durationMs: number; correct: number;
}
interface QuizSummaryDto {
  id: string; title: string; language: string; isActive: boolean;
}
interface PlayableQuestionDto {
  position: number; prompt: string; timeSec: number; points: number;
  options: { position: number; text: string }[];
}
interface AuthStatusDto { hasAdmin: boolean }
interface AuthSessionDto { token: string; username: string; expiresAt: string }
interface GameMetricsDto {
  totalRuns: number; uniquePlayers: number; avgCorrect: number;
  avgDurationMin: number; bestScore: number; bestPlayer: string | null;
}
interface QuestionDifficultyDto { prompt: string; timesAnswered: number; correctRate: number }
interface DashboardDto { metrics: GameMetricsDto; hardestQuestions: QuestionDifficultyDto[] }

interface AdminQuizDto {
  id: string; title: string; language: string; defaultTimeSec: number;
  defaultPoints: number; isActive: boolean; shuffleQuestions: boolean; shuffleOptions: boolean;
  questionsPerRun: number; questionCount: number;
}
interface AdminOptionDto { text: string; isCorrect: boolean; position: number }
interface AdminQuestionDto {
  id: string; prompt: string; position: number; timeSec: number | null;
  points: number | null; options: AdminOptionDto[];
}
interface CreateQuizParams {
  title: string; defaultTimeSec?: number; defaultPoints?: number;
  shuffleQuestions?: boolean; shuffleOptions?: boolean;
}
interface QuestionInputDto {
  prompt: string; timeSec?: number | null; points?: number | null;
  options: { text: string; isCorrect: boolean }[];
}

interface StartRunParams { playerName: string; wallet?: string | null }
interface StartedRunDto {
  runId: string; quizTitle: string;
  questions: {
    runQuestionId: string; position: number; prompt: string;
    timeSec: number; points: number;
    options: { position: number; text: string }[];
  }[];
}
interface SubmitAnswerParams {
  runId: string; runQuestionId: string; chosenPosition: number | null; answerMs: number | null;
}
interface RunResultDto {
  points: number; correct: number; total: number; durationMs: number; rankPosition: number | null;
}

interface AppSettingsDto { walletCaptureEnabled: boolean }

interface GamehubApi {
  versions: { electron: string; chrome: string; node: string };
  appName: string;
  ping(): Promise<IpcResult<string>>;
  getActiveQuiz(): Promise<IpcResult<QuizSummaryDto | null>>;
  getPlayableQuestions(quizId: string): Promise<IpcResult<PlayableQuestionDto[]>>;
  getRanking(gameId: string): Promise<IpcResult<RankingEntryDto[]>>;
  getPublicSettings(): Promise<IpcResult<AppSettingsDto>>;
  game: {
    start(params: StartRunParams): Promise<IpcResult<StartedRunDto>>;
    submitAnswer(params: SubmitAnswerParams): Promise<IpcResult<{ recorded: boolean; isCorrect: boolean }>>;
    finish(runId: string, totalDurationMs: number): Promise<IpcResult<RunResultDto>>;
  };
  auth: {
    status(): Promise<IpcResult<AuthStatusDto>>;
    setup(username: string, password: string): Promise<IpcResult<AuthSessionDto>>;
    login(username: string, password: string): Promise<IpcResult<AuthSessionDto>>;
    logout(token: string): Promise<IpcResult<null>>;
  };
  getDashboard(token: string, gameId: string): Promise<IpcResult<DashboardDto>>;
  adminQuiz: {
    list(token: string): Promise<IpcResult<AdminQuizDto[]>>;
    create(token: string, params: CreateQuizParams): Promise<IpcResult<AdminQuizDto>>;
    importMarkdown(token: string, quizId: string, markdown: string): Promise<IpcResult<AdminQuestionDto[]>>;
    setQuestions(token: string, quizId: string, questions: QuestionInputDto[]): Promise<IpcResult<AdminQuestionDto[]>>;
    getQuestions(token: string, quizId: string): Promise<IpcResult<AdminQuestionDto[]>>;
    activate(token: string, quizId: string): Promise<IpcResult<null>>;
    remove(token: string, quizId: string): Promise<IpcResult<null>>;
    updateSettings(token: string, quizId: string, settings: { shuffleQuestions?: boolean; shuffleOptions?: boolean; questionsPerRun?: number }): Promise<IpcResult<AdminQuizDto>>;
  };
  settings: {
    get(token: string): Promise<IpcResult<AppSettingsDto>>;
    setWalletCapture(token: string, enabled: boolean): Promise<IpcResult<null>>;
  };
}

declare global {
  interface Window { gamehub: GamehubApi }
}
export {};