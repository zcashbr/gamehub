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

interface StartRunParams { playerName: string; wallet?: string | null; quizId?: string | null }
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

interface AppSettingsDto { walletCaptureEnabled: boolean; rankingSplitByLevel?: boolean }

interface PublicLevelDto { id: string; label: string; quizId: string; quizTitle: string }
interface AdminLevelDto {
  id: string; label: string; position: number; isEnabled: boolean;
  quizId: string; quizTitle: string; questionCount: number;
}
interface CreateLevelParams { label: string; quizId: string; isEnabled?: boolean }
interface UpdateLevelParams { label?: string; quizId?: string; isEnabled?: boolean }

type ScreensaverModeDto = "sequential" | "random";
interface ScreensaverVideoDto { id: string; label: string; position: number; url: string }
interface ScreensaverConfigDto { enabled: boolean; idleSec: number; mode: ScreensaverModeDto; muted: boolean }
interface ScreensaverPublicDto { config: ScreensaverConfigDto; videos: ScreensaverVideoDto[] }
interface ScreensaverAdminDto { config: ScreensaverConfigDto; videos: ScreensaverVideoDto[] }
interface ScreensaverConfigPatch { enabled?: boolean; idleSec?: number; mode?: ScreensaverModeDto; muted?: boolean }
interface AddVideoResultDto { added: boolean; video?: ScreensaverVideoDto }

interface RankingLevelTabDto { levelId: string; label: string; quizId: string }
interface RankingConfigDto { splitByLevel: boolean; tabs: RankingLevelTabDto[] }

interface GamehubApi {
  versions: { electron: string; chrome: string; node: string };
  appName: string;
  ping(): Promise<IpcResult<string>>;
  getActiveQuiz(): Promise<IpcResult<QuizSummaryDto | null>>;
  getPlayableQuestions(quizId: string): Promise<IpcResult<PlayableQuestionDto[]>>;
  getRanking(gameId: string, quizId?: string | null): Promise<IpcResult<RankingEntryDto[]>>;
  getRankingConfig(): Promise<IpcResult<RankingConfigDto>>;
  getPublicSettings(): Promise<IpcResult<AppSettingsDto>>;
  getPublicLevels(): Promise<IpcResult<PublicLevelDto[]>>;
  getScreensaverPublic(): Promise<IpcResult<ScreensaverPublicDto>>;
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
  adminLevels: {
    list(token: string): Promise<IpcResult<AdminLevelDto[]>>;
    create(token: string, params: CreateLevelParams): Promise<IpcResult<AdminLevelDto>>;
    update(token: string, levelId: string, params: UpdateLevelParams): Promise<IpcResult<AdminLevelDto>>;
    remove(token: string, levelId: string): Promise<IpcResult<null>>;
    reorder(token: string, orderedIds: string[]): Promise<IpcResult<AdminLevelDto[]>>;
  };
  adminRanking: {
    setSplitByLevel(token: string, enabled: boolean): Promise<IpcResult<null>>;
  };
  adminScreensaver: {
    get(token: string): Promise<IpcResult<ScreensaverAdminDto>>;
    setConfig(token: string, patch: ScreensaverConfigPatch): Promise<IpcResult<ScreensaverAdminDto>>;
    addVideo(token: string): Promise<IpcResult<AddVideoResultDto>>;
    removeVideo(token: string, videoId: string): Promise<IpcResult<null>>;
    reorder(token: string, orderedIds: string[]): Promise<IpcResult<ScreensaverAdminDto>>;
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