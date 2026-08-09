/**
 * Logger de erros em disco (processo main).
 *
 * Grava erros num arquivo em %appdata%/GameHub/logs/errors.log para consulta
 * após o evento — porque no app empacotado (.exe) o console não fica visível.
 *
 * Formato: uma linha JSON por erro (JSON Lines), fácil de ler e de filtrar.
 * Rotação simples: se o arquivo passar de ~2 MB, renomeia para errors.log.1
 * (mantendo só o backup mais recente) e começa um novo. Isso evita o log
 * crescer indefinidamente num quiosque que fica dias ligado.
 *
 * Falhas ao logar são engolidas: registrar erro nunca pode derrubar o app.
 */

import { app } from "electron";
import { join } from "node:path";
import {
  existsSync,
  mkdirSync,
  appendFileSync,
  statSync,
  renameSync,
} from "node:fs";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

function logsDir(): string {
  const dir = join(app.getPath("userData"), "logs");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function logPath(): string {
  return join(logsDir(), "errors.log");
}

function rotateIfNeeded(file: string): void {
  try {
    if (existsSync(file) && statSync(file).size > MAX_BYTES) {
      const backup = `${file}.1`;
      renameSync(file, backup); // sobrescreve o backup anterior
    }
  } catch {
    // ignora falha de rotação
  }
}

/** Serializa um erro (incluindo campos não-enumeráveis como stack). */
function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      // code existe em DomainError e em erros do Prisma
      code: (error as { code?: unknown }).code,
      stack: error.stack,
    };
  }
  return { value: String(error) };
}

/**
 * Registra um erro no arquivo de log. `context` identifica a origem (ex.: o
 * nome do canal IPC). Nunca lança.
 */
export function logError(context: string, error: unknown): void {
  try {
    const file = logPath();
    rotateIfNeeded(file);
    const entry = {
      ts: new Date().toISOString(),
      context,
      error: serializeError(error),
    };
    appendFileSync(file, JSON.stringify(entry) + "\n", "utf-8");
  } catch {
    // Nunca deixa o logging derrubar o fluxo.
  }
}

/** Caminho do arquivo de log (para exibir ao operador, se necessário). */
export function getErrorLogPath(): string {
  return logPath();
}