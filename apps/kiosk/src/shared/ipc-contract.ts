/**
 * Contrato IPC — a "interface" entre o renderer e o main.
 *
 * Define os nomes dos canais e os tipos de entrada/saída de cada operação.
 * Tanto o main (quem implementa) quanto o preload (quem expõe) importam daqui,
 * garantindo que os dois lados concordem. Nenhum lado importa código do outro —
 * só este contrato.
 *
 * Convenção de nome de canal: "dominio:acao" (ex.: "quiz:list").
 */

/** Resultado padronizado de uma chamada IPC: sucesso com dados, ou erro. */
export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };

/** Nomes dos canais IPC. Centralizados para evitar strings mágicas soltas. */
export const IpcChannels = {
  // Diagnóstico
  ping: "app:ping",
  // Quiz (leitura pública para o jogo)
  quizGetActive: "quiz:getActive",
  quizGetPlayable: "quiz:getPlayable",
  // Gameplay (partida — público)
  gameStartRun: "game:startRun",
  gameSubmitAnswer: "game:submitAnswer",
  gameFinishRun: "game:finishRun",
  // Ranking
  rankingList: "ranking:list",
  // Admin: backup (CSV) e reset do ranking (exige sessão)
  rankingExport: "admin:ranking:export",
  rankingClear: "admin:ranking:clear",
  // Auth (admin)
  authStatus: "auth:status",
  authSetup: "auth:setup",
  authLogin: "auth:login",
  authLogout: "auth:logout",
  // Métricas (dashboard admin — exige sessão)
  metricsDashboard: "metrics:dashboard",
  // Admin: gestão de quizzes (exige sessão)
  adminQuizList: "admin:quiz:list",
  adminQuizCreate: "admin:quiz:create",
  adminQuizImportMd: "admin:quiz:importMarkdown",
  adminQuizSetQuestions: "admin:quiz:setQuestions",
  adminQuizGetQuestions: "admin:quiz:getQuestions",
  adminQuizActivate: "admin:quiz:activate",
  adminQuizDelete: "admin:quiz:delete",
  adminQuizUpdateSettings: "admin:quiz:updateSettings",
  // Configurações (admin)
  settingsGet: "admin:settings:get",
  settingsSetWallet: "admin:settings:setWallet",
  // Configurações públicas (para o jogo saber o que exibir)
  settingsPublic: "settings:public",
} as const;

export type IpcChannel = (typeof IpcChannels)[keyof typeof IpcChannels];

/** Uma linha do ranking para exibição na tela. */
export interface RankingEntryDto {
  runId: string;
  playerName: string;
  points: number;
  durationMs: number;
  correct: number;
}

/** Resumo de um quiz para a tela. */
export interface QuizSummaryDto {
  id: string;
  title: string;
  language: string;
  isActive: boolean;
}

/** Pergunta jogável entregue ao renderer (sem revelar qual opção é a correta). */
export interface PlayableQuestionDto {
  position: number;
  prompt: string;
  timeSec: number;
  points: number;
  options: { position: number; text: string }[];
}

/** Estado da autenticação, para a tela decidir entre setup e login. */
export interface AuthStatusDto {
  /** Se já existe algum admin cadastrado (senão, é o primeiro setup). */
  hasAdmin: boolean;
}

/** Sessão retornada ao logar/setar. O token é guardado pelo renderer em memória. */
export interface AuthSessionDto {
  token: string;
  username: string;
  expiresAt: string;
}

/** Métricas gerais do dashboard. */
export interface GameMetricsDto {
  totalRuns: number;
  uniquePlayers: number;
  avgCorrect: number;
  avgDurationMin: number;
  bestScore: number;
  bestPlayer: string | null;
}

/** Dificuldade de uma pergunta. */
export interface QuestionDifficultyDto {
  prompt: string;
  timesAnswered: number;
  correctRate: number;
}

/** Payload completo do dashboard. */
export interface DashboardDto {
  metrics: GameMetricsDto;
  hardestQuestions: QuestionDifficultyDto[];
}

/** Quiz completo para o admin (inclui flags de shuffle). */
export interface AdminQuizDto {
  id: string;
  title: string;
  language: string;
  defaultTimeSec: number;
  defaultPoints: number;
  isActive: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  questionsPerRun: number;
  /** Total de perguntas cadastradas no quiz (para o admin saber o banco). */
  questionCount: number;
}

/** Uma opção de pergunta no admin (mostra qual é a correta). */
export interface AdminOptionDto {
  text: string;
  isCorrect: boolean;
  position: number;
}

/** Uma pergunta no admin (com a resposta correta visível — é área protegida). */
export interface AdminQuestionDto {
  id: string;
  prompt: string;
  position: number;
  timeSec: number | null;
  points: number | null;
  options: AdminOptionDto[];
}

/** Parâmetros para criar um quiz. */
export interface CreateQuizParams {
  title: string;
  defaultTimeSec?: number;
  defaultPoints?: number;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
}

/** Uma pergunta enviada pelo formulário do admin. */
export interface QuestionInputDto {
  prompt: string;
  timeSec?: number | null;
  points?: number | null;
  options: { text: string; isCorrect: boolean }[];
}

/** Parâmetros para iniciar uma partida. */
export interface StartRunParams {
  playerName: string;
  wallet?: string | null;
}

/** Uma partida iniciada: id + perguntas para jogar (sem a resposta correta). */
export interface StartedRunDto {
  runId: string;
  quizTitle: string;
  questions: {
    runQuestionId: string;
    position: number;
    prompt: string;
    timeSec: number;
    points: number;
    options: { position: number; text: string }[];
  }[];
}

/** Uma resposta enviada durante a partida. */
export interface SubmitAnswerParams {
  runId: string;
  runQuestionId: string;
  chosenPosition: number | null;
  answerMs: number | null;
}

/** Resultado final da partida. */
export interface RunResultDto {
  points: number;
  correct: number;
  total: number;
  durationMs: number;
  /** Posição no ranking (1-based), se computável. */
  rankPosition: number | null;
}

/** Configurações do app expostas ao admin. */
export interface AppSettingsDto {
  walletCaptureEnabled: boolean;
}


/** Resultado da exportação do ranking em CSV (diálogo "Salvar como"). */
export interface RankingExportResultDto {
  /** true se o arquivo foi salvo; false se o usuário cancelou o diálogo. */
  saved: boolean;
  /** Caminho onde foi salvo (quando saved = true). */
  path?: string;
  /** Quantas partidas foram exportadas. */
  count: number;
}

/** Resultado do reset do ranking. */
export interface RankingClearResultDto {
  /** Quantas partidas foram apagadas. */
  deleted: number;
}