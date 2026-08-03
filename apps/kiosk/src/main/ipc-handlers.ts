/**
 * Handlers IPC — a implementação, no main, de cada canal do contrato.
 *
 * Cada handler executa um serviço e devolve um IpcResult padronizado. Erros de
 * domínio (ValidationError, etc.) viram { ok:false, error } com código e
 * mensagem seguros — nunca vazamos stack traces ao renderer.
 *
 * Importante: as opções entregues ao renderer NÃO incluem qual é a correta
 * (isCorrect fica só no main). A correção da resposta acontece no main, quando
 * o jogador responde.
 */

import { ipcMain, dialog } from "electron";
import { writeFile } from "node:fs/promises";
import { DomainError, UnauthorizedError } from "@gamehub/domain";
import { getServices } from "./services/app-services.js";
import { runWithNativeDialog, getMainWindow } from "./kiosk-window.js";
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

/** Envolve um handler para padronizar sucesso/erro em IpcResult. */
function handle<T>(
  fn: (...args: unknown[]) => Promise<T>,
): (event: unknown, ...args: unknown[]) => Promise<IpcResult<T>> {
  return async (_event, ...args) => {
    try {
      const data = await fn(...args);
      return { ok: true, data };
    } catch (error) {
      if (error instanceof DomainError) {
        return { ok: false, error: { code: error.code, message: error.message } };
      }
      // Erro inesperado: log no main, mensagem genérica ao renderer.
      console.error("[ipc] erro inesperado:", error);
      return {
        ok: false,
        error: { code: "INTERNAL", message: "Erro interno inesperado" },
      };
    }
  };
}

/** Registra todos os handlers IPC. Chamado uma vez no boot do main. */
export function registerIpcHandlers(): void {
  const { quiz, run, auth, metrics, settings } = getServices();

  // Diagnóstico simples.
  ipcMain.handle(
    IpcChannels.ping,
    handle(async () => "pong"),
  );

  // --- Auth ---

  // Estado: já existe admin? (decide entre setup inicial e login)
  ipcMain.handle(
    IpcChannels.authStatus,
    handle(async (): Promise<AuthStatusDto> => {
      return { hasAdmin: await auth.hasAnyAdmin() };
    }),
  );

  // Setup inicial: cria o primeiro admin e já abre sessão.
  ipcMain.handle(
    IpcChannels.authSetup,
    handle(async (username: unknown, password: unknown): Promise<AuthSessionDto> => {
      if (await auth.hasAnyAdmin()) {
        throw new UnauthorizedError("O administrador já foi configurado");
      }
      await auth.createAdmin(String(username), String(password));
      const session = await auth.login(String(username), String(password));
      return {
        token: session.token,
        username: session.username,
        expiresAt: session.expiresAt.toISOString(),
      };
    }),
  );

  // Login.
  ipcMain.handle(
    IpcChannels.authLogin,
    handle(async (username: unknown, password: unknown): Promise<AuthSessionDto> => {
      const session = await auth.login(String(username), String(password));
      return {
        token: session.token,
        username: session.username,
        expiresAt: session.expiresAt.toISOString(),
      };
    }),
  );

  // Logout.
  ipcMain.handle(
    IpcChannels.authLogout,
    handle(async (token: unknown): Promise<null> => {
      auth.logout(token ? String(token) : undefined);
      return null;
    }),
  );

  // --- Métricas (exige sessão válida) ---

  ipcMain.handle(
    IpcChannels.metricsDashboard,
    handle(async (token: unknown, gameId: unknown): Promise<DashboardDto> => {
      // Guarda de autorização: valida a sessão ANTES de entregar dados.
      auth.requireSession(token ? String(token) : undefined);
      const dash = await metrics.getDashboard(String(gameId ?? "quiz"));
      return dash;
    }),
  );

  // --- Admin: gestão de quizzes (TODOS exigem sessão válida) ---

  const requireAuth = (token: unknown) =>
    auth.requireSession(token ? String(token) : undefined);

  const toQuizDto = (
    q: {
      id: string;
      title: string;
      language: string;
      defaultTimeSec: number;
      defaultPoints: number;
      isActive: boolean;
      shuffleQuestions: boolean;
      shuffleOptions: boolean;
      questionsPerRun: number;
    },
    questionCount = 0,
  ): AdminQuizDto => ({ ...q, questionCount });

  const toQuestionDto = (q: {
    id: string;
    prompt: string;
    position: number;
    timeSec: number | null;
    points: number | null;
    options: { text: string; isCorrect: boolean; position: number }[];
  }): AdminQuestionDto => ({
    id: q.id,
    prompt: q.prompt,
    position: q.position,
    timeSec: q.timeSec,
    points: q.points,
    options: q.options.map((o) => ({
      text: o.text,
      isCorrect: o.isCorrect,
      position: o.position,
    })),
  });

  ipcMain.handle(
    IpcChannels.adminQuizList,
    handle(async (token: unknown): Promise<AdminQuizDto[]> => {
      requireAuth(token);
      const quizzes = await quiz.listQuizzes();
      // Conta as perguntas de cada quiz (para o admin ver o tamanho do banco).
      const dtos = await Promise.all(
        quizzes.map(async (q) => {
          const questions = await quiz.getQuestions(q.id);
          return toQuizDto(q, questions.length);
        }),
      );
      return dtos;
    }),
  );

  ipcMain.handle(
    IpcChannels.adminQuizCreate,
    handle(async (token: unknown, params: unknown): Promise<AdminQuizDto> => {
      requireAuth(token);
      const p = (params ?? {}) as CreateQuizParams;
      const created = await quiz.createQuiz({
        title: p.title,
        defaultTimeSec: p.defaultTimeSec,
        defaultPoints: p.defaultPoints,
        shuffleQuestions: p.shuffleQuestions,
        shuffleOptions: p.shuffleOptions,
      });
      return toQuizDto(created);
    }),
  );

  ipcMain.handle(
    IpcChannels.adminQuizImportMd,
    handle(
      async (
        token: unknown,
        quizId: unknown,
        markdown: unknown,
      ): Promise<AdminQuestionDto[]> => {
        requireAuth(token);
        const questions = await quiz.importFromMarkdown(
          String(quizId),
          String(markdown),
        );
        return questions.map(toQuestionDto);
      },
    ),
  );

  ipcMain.handle(
    IpcChannels.adminQuizSetQuestions,
    handle(
      async (
        token: unknown,
        quizId: unknown,
        questions: unknown,
      ): Promise<AdminQuestionDto[]> => {
        requireAuth(token);
        const list = (questions ?? []) as QuestionInputDto[];
        const saved = await quiz.setQuestions(
          String(quizId),
          list.map((q) => ({
            prompt: q.prompt,
            timeSec: q.timeSec ?? null,
            points: q.points ?? null,
            options: q.options,
          })),
        );
        return saved.map(toQuestionDto);
      },
    ),
  );

  ipcMain.handle(
    IpcChannels.adminQuizGetQuestions,
    handle(
      async (token: unknown, quizId: unknown): Promise<AdminQuestionDto[]> => {
        requireAuth(token);
        const questions = await quiz.getQuestions(String(quizId));
        return questions.map(toQuestionDto);
      },
    ),
  );

  ipcMain.handle(
    IpcChannels.adminQuizActivate,
    handle(async (token: unknown, quizId: unknown): Promise<null> => {
      requireAuth(token);
      await quiz.activateQuiz(String(quizId));
      return null;
    }),
  );

  ipcMain.handle(
    IpcChannels.adminQuizDelete,
    handle(async (token: unknown, quizId: unknown): Promise<null> => {
      requireAuth(token);
      await quiz.deleteQuiz(String(quizId));
      return null;
    }),
  );

  ipcMain.handle(
    IpcChannels.adminQuizUpdateSettings,
    handle(
      async (
        token: unknown,
        quizId: unknown,
        settings: unknown,
      ): Promise<AdminQuizDto> => {
        requireAuth(token);
        const s = (settings ?? {}) as {
          shuffleQuestions?: boolean;
          shuffleOptions?: boolean;
          questionsPerRun?: number;
        };
        const updated = await quiz.updateQuizSettings(String(quizId), s);
        const questions = await quiz.getQuestions(String(quizId));
        return toQuizDto(updated, questions.length);
      },
    ),
  );

  // --- Configurações (admin) ---

  ipcMain.handle(
    IpcChannels.settingsGet,
    handle(async (token: unknown): Promise<AppSettingsDto> => {
      requireAuth(token);
      return {
        walletCaptureEnabled: await settings.isWalletCaptureEnabled(),
      };
    }),
  );

  ipcMain.handle(
    IpcChannels.settingsSetWallet,
    handle(async (token: unknown, enabled: unknown): Promise<null> => {
      requireAuth(token);
      await settings.setWalletCaptureEnabled(Boolean(enabled));
      return null;
    }),
  );

  // Retorna o quiz ativo (ou null), como resumo para a tela.
  ipcMain.handle(
    IpcChannels.quizGetActive,
    handle(async (): Promise<QuizSummaryDto | null> => {
      const active = await quiz.getActiveQuiz();
      if (!active) return null;
      return {
        id: active.id,
        title: active.title,
        language: active.language,
        isActive: active.isActive,
      };
    }),
  );

  // Retorna as perguntas jogáveis de um quiz, SEM revelar a opção correta.
  ipcMain.handle(
    IpcChannels.quizGetPlayable,
    handle(async (quizId: unknown): Promise<PlayableQuestionDto[]> => {
      const questions = await quiz.getPlayableQuestions(String(quizId));
      return questions.map((q) => ({
        position: q.position,
        prompt: q.prompt,
        timeSec: q.timeSec,
        points: q.points,
        options: q.options.map((o) => ({
          position: o.position,
          text: o.text,
        })),
      }));
    }),
  );

  // Configuração pública (sem auth): o jogo precisa saber se mostra o campo
  // de carteira. Só expõe flags não-sensíveis.
  ipcMain.handle(
    IpcChannels.settingsPublic,
    handle(async (): Promise<AppSettingsDto> => {
      return {
        walletCaptureEnabled: await settings.isWalletCaptureEnabled(),
      };
    }),
  );

  // --- Gameplay (público) ---

  // helper interno para iniciar a partida via RunService.
  async function startGameRun(
    p: StartRunParams,
    quizId: string,
    playable: Awaited<ReturnType<typeof quiz.getPlayableQuestions>>,
    walletCaptureEnabled: boolean,
  ) {
    return run.startRun({
      gameId: "quiz",
      playerName: p.playerName,
      wallet: p.wallet ?? null,
      quizId,
      seasonId: null,
      questions: playable,
      walletCaptureEnabled,
    });
  }

  // Inicia uma partida do quiz ATIVO. O main resolve as perguntas (com a
  // resposta correta) e persiste o snapshot; ao renderer devolve as perguntas
  // SEM a resposta correta, para não vazar o gabarito ao DevTools.
  ipcMain.handle(
    IpcChannels.gameStartRun,
    handle(async (params: unknown): Promise<StartedRunDto> => {
      const p = (params ?? {}) as StartRunParams;
      const active = await quiz.getActiveQuiz();
      if (!active) {
        throw new DomainError("NO_ACTIVE_QUIZ", "Nenhum quiz ativo no momento");
      }
      const playable = await quiz.getPlayableQuestions(active.id);

      // Lê a configuração de captura de carteira (admin pode ligar/desligar).
      const walletCaptureEnabled = await settings.isWalletCaptureEnabled();

      const { run: created, questions } = await startGameRun(
        p,
        active.id,
        playable,
        walletCaptureEnabled,
      );

      return {
        runId: created.id,
        quizTitle: active.title,
        questions: questions.map((q) => ({
          runQuestionId: q.id,
          position: q.position,
          prompt: q.prompt,
          timeSec: q.timeSec,
          points: q.points,
          options: q.options
            .slice()
            .sort((a, b) => a.position - b.position)
            .map((o) => ({ position: o.position, text: o.text })),
        })),
      };
    }),
  );

  ipcMain.handle(
    IpcChannels.gameSubmitAnswer,
    handle(async (params: unknown): Promise<{ recorded: boolean }> => {
      const p = (params ?? {}) as SubmitAnswerParams;
      const result = await run.submitAnswer({
        runId: p.runId,
        runQuestionId: p.runQuestionId,
        chosenPosition: p.chosenPosition,
        answerMs: p.answerMs,
      });
      // Devolve APENAS se a resposta dada estava certa (booleano), nunca qual
      // era a opção correta. A resposta já está travada quando isto retorna, então
      // saber "acertou?" não permite corrigir — é só feedback.
      return { recorded: result.recorded, isCorrect: result.isCorrect };
    }),
  );

  ipcMain.handle(
    IpcChannels.gameFinishRun,
    handle(
      async (
        runId: unknown,
        totalDurationMs: unknown,
      ): Promise<RunResultDto> => {
        const score = await run.finishRun(
          String(runId),
          typeof totalDurationMs === "number" ? totalDurationMs : undefined,
        );
        const ranking = await run.getRanking("quiz", null, 100);
        const idx = ranking.findIndex((r) => r.runId === String(runId));
        return {
          points: score.points,
          correct: score.correct,
          total: score.total,
          durationMs: score.durationMs,
          rankPosition: idx >= 0 ? idx + 1 : null,
        };
      },
    ),
  );

  // Retorna o ranking de um jogo.
  ipcMain.handle(
    IpcChannels.rankingList,
    handle(async (gameId: unknown): Promise<RankingEntryDto[]> => {
      const entries = await run.getRanking(String(gameId ?? "quiz"));
      return entries.map((e) => ({
        runId: e.runId,
        playerName: e.playerName,
        points: e.points,
        durationMs: e.durationMs,
        correct: e.correct,
      }));
    }),
  );

  // Admin: exporta todas as partidas em CSV via diálogo "Salvar como".
  ipcMain.handle(
    IpcChannels.rankingExport,
    handle(async (token: unknown): Promise<RankingExportResultDto> => {
      requireAuth(token);
      const rows = await run.exportRuns("quiz");

      // Monta o CSV (separador ';' para o Excel pt-BR; BOM para acentos).
      const header = [
        "Posicao",
        "Jogador",
        "Carteira",
        "Pontos",
        "Acertos",
        "Duracao_ms",
        "Duracao_s",
        "Inicio",
        "Fim",
        "Status",
      ];
      const lines = rows.map((r, i) =>
        [
          i + 1,
          r.playerName,
          r.wallet ?? "",
          r.points,
          r.correct,
          r.durationMs,
          (r.durationMs / 1000).toFixed(3),
          r.startedAt.toISOString(),
          r.finishedAt ? r.finishedAt.toISOString() : "",
          r.status,
        ]
          .map(csvCell)
          .join(";"),
      );
      const csv = "\uFEFF" + [header.join(";"), ...lines].join("\r\n");

      // Diálogo "Salvar como". Envolvido em runWithNativeDialog para suspender
      // o alwaysOnTop do kiosk enquanto o diálogo está aberto (senão a janela
      // rouba o foco e os botões Salvar/Cancelar não respondem).
      const win = getMainWindow();
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      const dialogOpts = {
        title: "Salvar backup do ranking",
        defaultPath: `ranking-gamehub-${stamp}.csv`,
        filters: [{ name: "CSV", extensions: ["csv"] }],
      };
      const result = await runWithNativeDialog(() =>
        win
          ? dialog.showSaveDialog(win, dialogOpts)
          : dialog.showSaveDialog(dialogOpts),
      );

      if (result.canceled || !result.filePath) {
        return { saved: false, count: rows.length };
      }

      await writeFile(result.filePath, csv, "utf8");
      return { saved: true, path: result.filePath, count: rows.length };
    }),
  );

  // Admin: apaga TODAS as partidas (ranking zerado). Quizzes permanecem.
  ipcMain.handle(
    IpcChannels.rankingClear,
    handle(async (token: unknown): Promise<RankingClearResultDto> => {
      requireAuth(token);
      const deleted = await run.clearRuns("quiz");
      return { deleted };
    }),
  );
}

/** Escapa um valor para célula CSV (aspas e separadores). */
function csvCell(value: unknown): string {
  const s = String(value ?? "");
  if (/[";\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}