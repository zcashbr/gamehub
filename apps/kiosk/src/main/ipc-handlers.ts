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
  type PublicLevelDto,
  type AdminLevelDto,
  type CreateLevelParams,
  type UpdateLevelParams,
  type ScreensaverPublicDto,
  type ScreensaverAdminDto,
  type ScreensaverConfigPatch,
  type ScreensaverVideoDto,
  type AddVideoResultDto,
  type RankingConfigDto,
} from "../shared/ipc-contract.js";
import { videoUrl } from "./screensaver-main.js";
import { logError } from "./error-log.js";

/**
 * Envolve um handler para padronizar sucesso/erro em IpcResult.
 *
 * `context` (opcional) identifica a origem no log em disco — normalmente o nome
 * do canal. Erros de domínio são logados como "avisos" (esperados: validação,
 * não encontrado); erros inesperados são logados como falhas e o renderer só
 * recebe uma mensagem genérica (nunca vaza stack trace).
 */
function handle<T>(
  fn: (...args: unknown[]) => Promise<T>,
  context = "ipc",
): (event: unknown, ...args: unknown[]) => Promise<IpcResult<T>> {
  return async (_event, ...args) => {
    try {
      const data = await fn(...args);
      return { ok: true, data };
    } catch (error) {
      if (error instanceof DomainError) {
        // Erro esperado (validação/regra de negócio): registra e devolve como está.
        logError(`${context}:domain`, error);
        return { ok: false, error: { code: error.code, message: error.message } };
      }
      // Erro inesperado: log completo no disco, mensagem genérica ao renderer.
      console.error("[ipc] erro inesperado:", error);
      logError(`${context}:internal`, error);
      return {
        ok: false,
        error: { code: "INTERNAL", message: "Erro interno inesperado" },
      };
    }
  };
}

/** Registra todos os handlers IPC. Chamado uma vez no boot do main. */
export function registerIpcHandlers(): void {
  const { quiz, run, auth, metrics, settings, levels, screensaver } = getServices();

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

  // --- Níveis: leitura pública (tela inicial, sem auth) ---

  ipcMain.handle(
    IpcChannels.levelsPublic,
    handle(async (): Promise<PublicLevelDto[]> => {
      const list = await levels.listPlayableLevels();
      return list.map((l) => ({
        id: l.id,
        label: l.label,
        quizId: l.quizId,
        quizTitle: l.quizTitle,
      }));
    }),
  );

  // --- Níveis: gestão admin (TODOS exigem sessão válida) ---

  const toLevelDto = (l: {
    id: string;
    label: string;
    position: number;
    isEnabled: boolean;
    quizId: string;
    quizTitle: string;
    questionCount: number;
  }): AdminLevelDto => ({
    id: l.id,
    label: l.label,
    position: l.position,
    isEnabled: l.isEnabled,
    quizId: l.quizId,
    quizTitle: l.quizTitle,
    questionCount: l.questionCount,
  });

  ipcMain.handle(
    IpcChannels.adminLevelList,
    handle(async (token: unknown): Promise<AdminLevelDto[]> => {
      requireAuth(token);
      const list = await levels.listLevels();
      return list.map(toLevelDto);
    }),
  );

  ipcMain.handle(
    IpcChannels.adminLevelCreate,
    handle(async (token: unknown, params: unknown): Promise<AdminLevelDto> => {
      requireAuth(token);
      const p = (params ?? {}) as CreateLevelParams;
      const created = await levels.createLevel({
        label: p.label,
        quizId: p.quizId,
        isEnabled: p.isEnabled,
      });
      return toLevelDto(created);
    }),
  );

  ipcMain.handle(
    IpcChannels.adminLevelUpdate,
    handle(
      async (
        token: unknown,
        levelId: unknown,
        params: unknown,
      ): Promise<AdminLevelDto> => {
        requireAuth(token);
        const p = (params ?? {}) as UpdateLevelParams;
        const updated = await levels.updateLevel(String(levelId), {
          label: p.label,
          quizId: p.quizId,
          isEnabled: p.isEnabled,
        });
        return toLevelDto(updated);
      },
    ),
  );

  ipcMain.handle(
    IpcChannels.adminLevelDelete,
    handle(async (token: unknown, levelId: unknown): Promise<null> => {
      requireAuth(token);
      await levels.deleteLevel(String(levelId));
      return null;
    }),
  );

  ipcMain.handle(
    IpcChannels.adminLevelReorder,
    handle(
      async (token: unknown, orderedIds: unknown): Promise<AdminLevelDto[]> => {
        requireAuth(token);
        const ids = Array.isArray(orderedIds) ? orderedIds.map(String) : [];
        const list = await levels.reorderLevels(ids);
        return list.map(toLevelDto);
      },
    ),
  );

  // --- Screensaver (protetor de tela em vídeo) ---

  const toVideoDto = (v: {
    id: string;
    label: string;
    position: number;
    fileName: string;
  }): ScreensaverVideoDto => ({
    id: v.id,
    label: v.label,
    position: v.position,
    url: videoUrl(v.fileName),
  });

  // Público (sem auth): o player precisa da config e da lista de vídeos.
  ipcMain.handle(
    IpcChannels.screensaverConfigPublic,
    handle(async (): Promise<ScreensaverPublicDto> => {
      const [config, videos] = await Promise.all([
        screensaver.getConfig(),
        screensaver.listVideos(),
      ]);
      return { config, videos: videos.map(toVideoDto) };
    }),
  );

  // Admin: config + vídeos para o painel.
  ipcMain.handle(
    IpcChannels.adminScreensaverGet,
    handle(async (token: unknown): Promise<ScreensaverAdminDto> => {
      requireAuth(token);
      const [config, videos] = await Promise.all([
        screensaver.getConfig(),
        screensaver.listVideos(),
      ]);
      return { config, videos: videos.map(toVideoDto) };
    }),
  );

  ipcMain.handle(
    IpcChannels.adminScreensaverSetConfig,
    handle(async (token: unknown, patch: unknown): Promise<ScreensaverAdminDto> => {
      requireAuth(token);
      const p = (patch ?? {}) as ScreensaverConfigPatch;
      await screensaver.updateConfig({
        ...(p.enabled !== undefined ? { enabled: p.enabled } : {}),
        ...(p.idleSec !== undefined ? { idleSec: p.idleSec } : {}),
        ...(p.mode !== undefined ? { mode: p.mode } : {}),
        ...(p.muted !== undefined ? { muted: p.muted } : {}),
      });
      const [config, videos] = await Promise.all([
        screensaver.getConfig(),
        screensaver.listVideos(),
      ]);
      return { config, videos: videos.map(toVideoDto) };
    }),
  );

  // Adiciona um vídeo: abre o diálogo nativo "Abrir arquivo" (só .mp4), copia
  // para a pasta e indexa. Usa runWithNativeDialog para não perder o foco do
  // diálogo no modo kiosk (mesmo cuidado do export de ranking).
  ipcMain.handle(
    IpcChannels.adminScreensaverAddVideo,
    handle(async (token: unknown): Promise<AddVideoResultDto> => {
      requireAuth(token);
      const win = getMainWindow();
      const dialogOpts = {
        title: "Escolher vídeo do protetor de tela (MP4)",
        properties: ["openFile" as const],
        filters: [{ name: "Vídeo MP4", extensions: ["mp4"] }],
      };
      const result = await runWithNativeDialog(() =>
        win
          ? dialog.showOpenDialog(win, dialogOpts)
          : dialog.showOpenDialog(dialogOpts),
      );
      if (result.canceled || result.filePaths.length === 0) {
        return { added: false };
      }
      const sourcePath = result.filePaths[0]!;
      const originalName = sourcePath.split(/[\\/]/).pop() ?? "video.mp4";
      const created = await screensaver.addVideo(sourcePath, originalName);
      return { added: true, video: toVideoDto(created) };
    }),
  );

  ipcMain.handle(
    IpcChannels.adminScreensaverRemoveVideo,
    handle(async (token: unknown, videoId: unknown): Promise<null> => {
      requireAuth(token);
      await screensaver.removeVideo(String(videoId));
      return null;
    }),
  );

  ipcMain.handle(
    IpcChannels.adminScreensaverReorder,
    handle(async (token: unknown, orderedIds: unknown): Promise<ScreensaverAdminDto> => {
      requireAuth(token);
      const ids = Array.isArray(orderedIds) ? orderedIds.map(String) : [];
      await screensaver.reorderVideos(ids);
      const [config, videos] = await Promise.all([
        screensaver.getConfig(),
        screensaver.listVideos(),
      ]);
      return { config, videos: videos.map(toVideoDto) };
    }),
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

      // Resolve QUAL quiz jogar:
      //  - se o renderer mandou um quizId (nível escolhido), usa esse;
      //  - senão, cai no quiz ATIVO (comportamento antigo, retrocompatível).
      let target: { id: string; title: string } | null = null;
      if (p.quizId) {
        const chosen = await quiz.getQuiz(String(p.quizId));
        target = { id: chosen.id, title: chosen.title };
      } else {
        const active = await quiz.getActiveQuiz();
        if (active) target = { id: active.id, title: active.title };
      }
      if (!target) {
        throw new DomainError("NO_ACTIVE_QUIZ", "Nenhum quiz ativo no momento");
      }

      const playable = await quiz.getPlayableQuestions(target.id);

      // Lê a configuração de captura de carteira (admin pode ligar/desligar).
      const walletCaptureEnabled = await settings.isWalletCaptureEnabled();

      const { run: created, questions } = await startGameRun(
        p,
        target.id,
        playable,
        walletCaptureEnabled,
      );

      return {
        runId: created.id,
        quizTitle: target.title,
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

  // Retorna o ranking de um jogo. quizId opcional filtra por nível (o quiz do
  // nível). Sem quizId, é o ranking geral (todas as partidas do jogo).
  ipcMain.handle(
    IpcChannels.rankingList,
    handle(
      async (gameId: unknown, quizId: unknown): Promise<RankingEntryDto[]> => {
        const qid =
          typeof quizId === "string" && quizId.length > 0 ? quizId : null;
        const entries = await run.getRanking(
          String(gameId ?? "quiz"),
          null,
          20,
          qid,
        );
        return entries.map((e) => ({
          runId: e.runId,
          playerName: e.playerName,
          points: e.points,
          durationMs: e.durationMs,
          correct: e.correct,
        }));
      },
    ),
  );

  // Config pública do ranking: se separa por nível e as abas (a partir dos
  // níveis cadastrados). As abas seguem a ordem/rótulos dos níveis.
  ipcMain.handle(
    IpcChannels.rankingConfigPublic,
    handle(async (): Promise<RankingConfigDto> => {
      const splitByLevel = await settings.isRankingSplitByLevel();
      const levelList = await levels.listLevels();
      const tabs = levelList
        .filter((l) => l.isEnabled)
        .map((l) => ({ levelId: l.id, label: l.label, quizId: l.quizId }));
      return { splitByLevel, tabs };
    }),
  );

  // Admin: liga/desliga a separação do ranking por nível.
  ipcMain.handle(
    IpcChannels.adminRankingSetSplit,
    handle(async (token: unknown, enabled: unknown): Promise<null> => {
      requireAuth(token);
      await settings.setRankingSplitByLevel(Boolean(enabled));
      return null;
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