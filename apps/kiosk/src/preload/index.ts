/**
 * Preload — a ponte controlada entre o renderer (React) e o main (Node).
 *
 * Expõe window.gamehub com uma API mínima e explícita. O renderer nunca recebe
 * o ipcRenderer cru — só os métodos abaixo, cada um mapeando para um canal do
 * contrato IPC. Assim o renderer não pode invocar canais arbitrários.
 */

import { contextBridge, ipcRenderer } from "electron";
import {
  IpcChannels,
  type IpcResult,
  type RankingEntryDto,
  type QuizSummaryDto,
  type PlayableQuestionDto,
  type AuthStatusDto,
  type AuthSessionDto,
  type DashboardDto,
  type AdminQuizDto,
  type AdminQuestionDto,
  type CreateQuizParams,
  type QuestionInputDto,
  type StartRunParams,
  type StartedRunDto,
  type SubmitAnswerParams,
  type RunResultDto,
  type AppSettingsDto,
  type RankingExportResultDto,
  type RankingClearResultDto,
} from "../shared/ipc-contract.js";

const api = {
  /** Versões do runtime, úteis para diagnóstico. */
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  appName: "GameHub",

  /** Diagnóstico: deve retornar "pong". */
  ping(): Promise<IpcResult<string>> {
    return ipcRenderer.invoke(IpcChannels.ping);
  },

  /** Quiz ativo (ou null). */
  getActiveQuiz(): Promise<IpcResult<QuizSummaryDto | null>> {
    return ipcRenderer.invoke(IpcChannels.quizGetActive);
  },

  /** Perguntas jogáveis de um quiz (sem a resposta correta). */
  getPlayableQuestions(
    quizId: string,
  ): Promise<IpcResult<PlayableQuestionDto[]>> {
    return ipcRenderer.invoke(IpcChannels.quizGetPlayable, quizId);
  },

  /** Ranking de um jogo. */
  getRanking(gameId: string): Promise<IpcResult<RankingEntryDto[]>> {
    return ipcRenderer.invoke(IpcChannels.rankingList, gameId);
  },

  /** Admin: exporta o ranking em CSV (diálogo "Salvar como") e reseta. */
  ranking: {
    exportCsv(token: string): Promise<IpcResult<RankingExportResultDto>> {
      return ipcRenderer.invoke(IpcChannels.rankingExport, token);
    },
    clear(token: string): Promise<IpcResult<RankingClearResultDto>> {
      return ipcRenderer.invoke(IpcChannels.rankingClear, token);
    },
  },

  /** Configuração pública (o jogo usa para saber se mostra o campo carteira). */
  getPublicSettings(): Promise<IpcResult<AppSettingsDto>> {
    return ipcRenderer.invoke(IpcChannels.settingsPublic);
  },

  // --- Gameplay (público) ---
  game: {    start(params: StartRunParams): Promise<IpcResult<StartedRunDto>> {
      return ipcRenderer.invoke(IpcChannels.gameStartRun, params);
    },
    submitAnswer(
      params: SubmitAnswerParams,
    ): Promise<IpcResult<{ recorded: boolean; isCorrect: boolean }>> {
      return ipcRenderer.invoke(IpcChannels.gameSubmitAnswer, params);
    },
    finish(
      runId: string,
      totalDurationMs: number,
    ): Promise<IpcResult<RunResultDto>> {
      return ipcRenderer.invoke(
        IpcChannels.gameFinishRun,
        runId,
        totalDurationMs,
      );
    },
  },

  // --- Auth ---
  auth: {
    status(): Promise<IpcResult<AuthStatusDto>> {
      return ipcRenderer.invoke(IpcChannels.authStatus);
    },
    setup(
      username: string,
      password: string,
    ): Promise<IpcResult<AuthSessionDto>> {
      return ipcRenderer.invoke(IpcChannels.authSetup, username, password);
    },
    login(
      username: string,
      password: string,
    ): Promise<IpcResult<AuthSessionDto>> {
      return ipcRenderer.invoke(IpcChannels.authLogin, username, password);
    },
    logout(token: string): Promise<IpcResult<null>> {
      return ipcRenderer.invoke(IpcChannels.authLogout, token);
    },
  },

  // --- Métricas (exige token de sessão) ---
  getDashboard(
    token: string,
    gameId: string,
  ): Promise<IpcResult<DashboardDto>> {
    return ipcRenderer.invoke(IpcChannels.metricsDashboard, token, gameId);
  },

  // --- Admin: gestão de quizzes (exige token) ---
  adminQuiz: {
    list(token: string): Promise<IpcResult<AdminQuizDto[]>> {
      return ipcRenderer.invoke(IpcChannels.adminQuizList, token);
    },
    create(
      token: string,
      params: CreateQuizParams,
    ): Promise<IpcResult<AdminQuizDto>> {
      return ipcRenderer.invoke(IpcChannels.adminQuizCreate, token, params);
    },
    importMarkdown(
      token: string,
      quizId: string,
      markdown: string,
    ): Promise<IpcResult<AdminQuestionDto[]>> {
      return ipcRenderer.invoke(
        IpcChannels.adminQuizImportMd,
        token,
        quizId,
        markdown,
      );
    },
    setQuestions(
      token: string,
      quizId: string,
      questions: QuestionInputDto[],
    ): Promise<IpcResult<AdminQuestionDto[]>> {
      return ipcRenderer.invoke(
        IpcChannels.adminQuizSetQuestions,
        token,
        quizId,
        questions,
      );
    },
    getQuestions(
      token: string,
      quizId: string,
    ): Promise<IpcResult<AdminQuestionDto[]>> {
      return ipcRenderer.invoke(
        IpcChannels.adminQuizGetQuestions,
        token,
        quizId,
      );
    },
    activate(token: string, quizId: string): Promise<IpcResult<null>> {
      return ipcRenderer.invoke(IpcChannels.adminQuizActivate, token, quizId);
    },
    remove(token: string, quizId: string): Promise<IpcResult<null>> {
      return ipcRenderer.invoke(IpcChannels.adminQuizDelete, token, quizId);
    },
    updateSettings(
      token: string,
      quizId: string,
      settings: {
        shuffleQuestions?: boolean;
        shuffleOptions?: boolean;
        questionsPerRun?: number;
      },
    ): Promise<IpcResult<AdminQuizDto>> {
      return ipcRenderer.invoke(
        IpcChannels.adminQuizUpdateSettings,
        token,
        quizId,
        settings,
      );
    },
  },

  // --- Configurações (admin) ---
  settings: {
    get(token: string): Promise<IpcResult<AppSettingsDto>> {
      return ipcRenderer.invoke(IpcChannels.settingsGet, token);
    },
    setWalletCapture(
      token: string,
      enabled: boolean,
    ): Promise<IpcResult<null>> {
      return ipcRenderer.invoke(
        IpcChannels.settingsSetWallet,
        token,
        enabled,
      );
    },
  },
};

contextBridge.exposeInMainWorld("gamehub", api);