import { app, BrowserWindow, shell, globalShortcut } from "electron";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { registerIpcHandlers } from "./ipc-handlers.js";
import { initializeDatabase } from "./services/app-services.js";
import { setKioskWindow, isDialogOpen } from "./kiosk-window.js";
import {
  registerScreensaverSchemesAsPrivileged,
  registerScreensaverProtocol,
} from "./screensaver-main.js";

// Registra o esquema gamehub-video:// como privilegiado ANTES de o app ficar
// pronto (exigência do Electron: schemes privilegiados são declarados cedo).
registerScreensaverSchemesAsPrivileged();

const __dirname = fileURLToPath(new URL(".", import.meta.url));

// Nome do app: define a pasta de dados do usuário. Sem isto, o Electron usaria o
// nome do pacote npm ("@gamehub/kiosk"), gerando uma pasta com "@" e barra que
// causa problemas de caminho no Windows/SQLite. Fixamos um nome limpo: "GameHub".
// Precisa vir ANTES de qualquer uso de app.getPath("userData").
app.setName("GameHub");
try {
  const cleanUserData = join(app.getPath("appData"), "GameHub");
  app.setPath("userData", cleanUserData);
} catch (error) {
  console.error("[main] falha ao definir userData:", error);
}

/** Quando true, a janela abre travada em fullscreen (modo evento). */
const KIOSK_MODE = true;

/** Permite o fechamento real da janela (só via saída de emergência). */
let allowClose = false;

/** Contador da saída de emergência (Ctrl+Shift+Q x3). */
let emergencyCount = 0;
let emergencyTimer: NodeJS.Timeout | null = null;

/**
 * Registra os bloqueios de atalhos de fuga e a saída de emergência.
 * Só age no modo kiosk. Usa globalShortcut, que intercepta as teclas no nível do
 * app (enquanto ele tem foco).
 */
function registerKioskShortcuts(): void {
  if (!KIOSK_MODE) return;

  // Atalhos de fuga: registrados para "capturar" e não fazer nada (bloqueio).
  const blocked = [
    "Alt+F4",
    "Super", // tecla Windows
    "Alt+Tab",
    "F11",
    "CommandOrControl+W",
    "CommandOrControl+Shift+W",
    "CommandOrControl+R", // evita reload acidental
  ];
  for (const accel of blocked) {
    try {
      globalShortcut.register(accel, () => {
        // Não faz nada — apenas impede o comportamento padrão.
      });
    } catch {
      // Alguns atalhos (como Super/Alt+Tab) podem não ser capturáveis em todo
      // Windows; o SO às vezes os reserva. Seguimos com os que der.
    }
  }

  // Saída de emergência: Ctrl+Shift+Q três vezes em até 2 segundos encerra.
  globalShortcut.register("CommandOrControl+Shift+Q", () => {
    emergencyCount += 1;
    if (emergencyTimer) clearTimeout(emergencyTimer);
    emergencyTimer = setTimeout(() => {
      emergencyCount = 0;
    }, 2000);
    if (emergencyCount >= 3) {
      allowClose = true;
      app.quit();
    }
  });
}

/** True em desenvolvimento (electron-vite injeta a URL do dev server). */
const isDev = !!process.env["ELECTRON_RENDERER_URL"];

function createWindow(): void {
  // Ícone da janela: em dev usa o da pasta build; em produção, o empacotado
  // em resources. Se não existir, o Electron usa o default (sem erro).
  const iconPath = isDev
    ? join(process.cwd(), "apps", "kiosk", "build", "icon.ico")
    : join(
        (process as NodeJS.Process & { resourcesPath: string }).resourcesPath,
        "icon.ico",
      );

  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    icon: iconPath,
    // Modo kiosk: tela cheia travada, SEM barra de título/moldura.
    fullscreen: KIOSK_MODE,
    kiosk: KIOSK_MODE,
    frame: !KIOSK_MODE, // sem moldura (título, minimizar, fechar) no kiosk
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "../preload/index.cjs"),
      // --- Hardening de segurança (não negociável) ---
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Bloqueia a navegação para conteúdo remoto por padrão.
      webSecurity: true,
    },
  });

  // Registra a janela para diálogos nativos (ver kiosk-window.ts).
  setKioskWindow(window, KIOSK_MODE, () => allowClose);

  // No modo kiosk, impede que a janela seja fechada por vias normais (Alt+F4,
  // botão de fechar). Só a saída de emergência (abaixo) ou app.quit() encerram.
  if (KIOSK_MODE) {
    // Sempre no topo (nível elevado) — dificulta que Alt+Tab traga outra janela
    // à frente do totem. Combinado com o refoco abaixo, segura bem.
    window.setAlwaysOnTop(true, "screen-saver");
    // Se o app perder o foco (ex.: alguém conseguiu um Alt+Tab), traz de volta.
    // EXCEÇÃO: com um diálogo nativo aberto (isDialogOpen), NÃO refoca — senão o
    // "Salvar como" perde o foco e seus botões (Salvar/Cancelar) não respondem.
    window.on("blur", () => {
      if (KIOSK_MODE && !allowClose && !isDialogOpen()) {
        window.focus();
        window.setAlwaysOnTop(true, "screen-saver");
      }
    });
    window.on("close", (event) => {
      if (!allowClose) event.preventDefault();
    });
    // Garante fullscreen mesmo se algo tentar sair dele (exceto com diálogo aberto).
    window.on("leave-full-screen", () => {
      if (KIOSK_MODE && !allowClose && !isDialogOpen()) window.setFullScreen(true);
    });
  }

  // Mostra a janela só quando o conteúdo estiver pronto (evita flash branco).
  window.on("ready-to-show", () => {
    window.show();
  });

  // Impede que o app navegue para URLs externas dentro da janela.
  window.webContents.on("will-navigate", (event, url) => {
    if (isDev && process.env["ELECTRON_RENDERER_URL"] && url.startsWith(process.env["ELECTRON_RENDERER_URL"])) {
      return; // permite o HMR do dev server
    }
    event.preventDefault();
  });

  // Links externos abrem no navegador do sistema, nunca dentro do app.
  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  // Carrega o renderer: em dev, o dev server; em produção, o arquivo buildado.
  if (isDev) {
    void window.loadURL(process.env["ELECTRON_RENDERER_URL"]!);
    // DevTools aberto em dev para facilitar a depuração.
    window.webContents.openDevTools();
  } else {
    void window.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

// Ciclo de vida do app.
app.whenReady().then(async () => {
  // Garante o banco (caminho + schema) ANTES de tudo. No primeiro boot em
  // produção, isto cria as tabelas a partir das migrations empacotadas.
  try {
    await initializeDatabase();
  } catch (error) {
    console.error("[main] falha ao inicializar o banco:", error);
  }
  // Registra o handler do protocolo de vídeo do screensaver (depois de ready).
  registerScreensaverProtocol();
  // Registra os canais IPC (main <-> renderer) antes de abrir a janela.
  registerIpcHandlers();
  createWindow();
  // Ativa os bloqueios de teclado do modo kiosk (se ligado).
  registerKioskShortcuts();

  app.on("activate", () => {
    // No macOS é comum recriar a janela ao clicar no dock.
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Libera os atalhos globais ao encerrar (boa prática).
app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  // Encerra o app quando todas as janelas fecharem (exceto no macOS).
  if (process.platform !== "darwin") app.quit();
});