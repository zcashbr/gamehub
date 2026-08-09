export { RunService } from "./run/run-service.js";
export type {
  StartRunInput,
  SubmitAnswerInput,
} from "./run/run-service.js";

export { QuizService } from "./quiz/quiz-service.js";
export type {
  CreateQuizRequest,
  QuestionRequest,
} from "./quiz/quiz-service.js";

export type {
  QuizRepository,
  QuizRecord,
  QuestionRecord,
  OptionRecord,
  CreateQuizInput,
  UpdateQuizInput,
  QuestionInput as QuizQuestionInput,
  OptionInput,
} from "./quiz/quiz-repository.js";

export { InMemoryQuizRepository } from "./quiz/in-memory-quiz-repository.js";
export { PrismaQuizRepository } from "./quiz/prisma-quiz-repository.js";

// --- Níveis (tela inicial) ---
export { LevelService } from "./level/level-service.js";
export type {
  CreateLevelRequest,
  UpdateLevelRequest,
} from "./level/level-service.js";
export type {
  LevelRepository,
  LevelRecord,
  CreateLevelInput,
  UpdateLevelInput,
} from "./level/level-repository.js";
export { PrismaLevelRepository } from "./level/prisma-level-repository.js";
export {
  InMemoryLevelRepository,
} from "./level/in-memory-level-repository.js";
export type { QuizInfoProvider } from "./level/in-memory-level-repository.js";

// --- Screensaver (protetor de tela em vídeo) ---
export { ScreensaverService, ScreensaverKeys } from "./screensaver/screensaver-service.js";
export type {
  VideoStorage,
  ScreensaverMode,
  ScreensaverConfig,
} from "./screensaver/screensaver-service.js";
export type {
  ScreensaverRepository,
  ScreensaverVideoRecord,
  CreateScreensaverVideoInput,
} from "./screensaver/screensaver-repository.js";
export { PrismaScreensaverRepository } from "./screensaver/prisma-screensaver-repository.js";

export { AuthService } from "./auth/auth-service.js";
export type {
  PasswordHasher,
  AdminSession,
  AdminPublic,
} from "./auth/auth-service.js";
export type {
  AdminRepository,
  AdminRecord,
  CreateAdminInput,
} from "./auth/admin-repository.js";
export { InMemoryAdminRepository } from "./auth/in-memory-admin-repository.js";
export { PrismaAdminRepository } from "./auth/prisma-admin-repository.js";
export { Argon2idHasher } from "./auth/argon2id-hasher.js";

export { MetricsService } from "./metrics/metrics-service.js";
export type { DashboardData } from "./metrics/metrics-service.js";
export type {
  MetricsRepository,
  GameMetrics,
  QuestionDifficulty,
  MetricsRawData,
} from "./metrics/metrics-repository.js";
export { InMemoryMetricsRepository } from "./metrics/in-memory-metrics-repository.js";
export { PrismaMetricsRepository } from "./metrics/prisma-metrics-repository.js";

export { SettingsService, SettingKeys } from "./settings/settings-service.js";
export type { SettingsRepository } from "./settings/settings-repository.js";
export {
  InMemorySettingsRepository,
  PrismaSettingsRepository,
} from "./settings/settings-implementations.js";

export type {
  RunRepository,
  CreateRunInput,
  RecordResponseInput,
  FinalizeRunInput,
} from "./repositories/run-repository.js";

export { InMemoryRunRepository } from "./repositories/in-memory-run-repository.js";
export { PrismaRunRepository } from "./repositories/prisma-run-repository.js";

export type {
  PlayableQuestion,
  PlayableOption,
  RunRecord,
  RunQuestionRecord,
  ResponseRecord,
  RunScoreRecord,
  RankingEntry,
  RunExportRow,
} from "./repositories/types.js";