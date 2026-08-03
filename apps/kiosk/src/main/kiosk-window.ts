/**
 * Estado compartilhado da janela principal para diálogos nativos.
 *
 * No modo kiosk a janela é alwaysOnTop e refoca no blur; quando um diálogo
 * nativo ("Salvar como", etc.) abre, esse comportamento rouba o foco do diálogo
 * e seus botões (Salvar/Cancelar) deixam de responder. Este módulo isola o
 * estado e a rotina que suspende o comportamento kiosk enquanto um diálogo está
 * aberto — num módulo neutro, para evitar ciclo de import entre index e
 * ipc-handlers.
 */

import type { BrowserWindow } from "electron";

let mainWindow: BrowserWindow | null = null;
let kioskMode = false;
let allowCloseRef: () => boolean = () => false;
let dialogOpen = false;

/** Registrado pelo main ao criar a janela. */
export function setKioskWindow(
  win: BrowserWindow,
  isKiosk: boolean,
  allowClose: () => boolean,
): void {
  mainWindow = win;
  kioskMode = isKiosk;
  allowCloseRef = allowClose;
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });
}

/** true enquanto um diálogo nativo está aberto (o blur handler consulta isto). */
export function isDialogOpen(): boolean {
  return dialogOpen;
}

/** Retorna a janela principal (para usar como parent de diálogos nativos). */
export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

/**
 * Executa uma ação que abre diálogos nativos, suspendendo temporariamente o
 * alwaysOnTop para que o diálogo receba foco. Restaura o kiosk ao final.
 */
export async function runWithNativeDialog<T>(action: () => Promise<T>): Promise<T> {
  const win = mainWindow;
  dialogOpen = true;
  try {
    if (win && kioskMode) win.setAlwaysOnTop(false);
    return await action();
  } finally {
    dialogOpen = false;
    if (win && kioskMode && !allowCloseRef()) {
      win.setAlwaysOnTop(true, "screen-saver");
      win.focus();
    }
  }
}