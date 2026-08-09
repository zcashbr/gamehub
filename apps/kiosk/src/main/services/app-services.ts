/**
 * Composição dos serviços no processo main.
 *
 * Instancia os repositórios Prisma e os serviços uma única vez, e os
 * disponibiliza para os handlers IPC. Os serviços precisam de Node (Prisma), por
 * isso vivem aqui no main, nunca no renderer.
 *
 * O caminho do banco: em desenvolvimento, usa o dev.db do pacote data (o mesmo
 * dos testes). Em produção (app empacotado), o banco deve viver no diretório de
 * dados do usuário — isso será ajustado no lote de empacotamento. Por ora,
 * respeita DATABASE_URL do ambiente, com fallback para o dev.db.
 */

import {
  getPrisma,
  type PrismaClient,
} from "@gamehub/data";
import {
  QuizService,
  RunService,
  AuthService,
  MetricsService,
  SettingsService,
  LevelService,
  ScreensaverService,
  PrismaQuizRepository,
  PrismaLevelRepository,
  PrismaScreensaverRepository,
  PrismaRunRepository,
  PrismaAdminRepository,
  PrismaMetricsRepository,
  PrismaSettingsRepository,
  Argon2idHasher,
} from "@gamehub/services";
import { FsVideoStorage } from "../screensaver-main.js";
import { app } from "electron";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

// Diretório deste módulo compilado (em dev: apps/kiosk/out/main). Usamos para
// localizar a raiz do monorepo SEM depender de process.cwd(), que o
// electron-vite dev define como apps/kiosk e quebrava o caminho do banco.
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Sobe a árvore de diretórios a partir de startDir até encontrar a pasta
 * "packages/data/prisma" (a raiz do monorepo em dev). Se não achar (ex.: layout
 * inesperado), retorna null e o chamador cai no fallback antigo.
 */
function findProjectDataDir(startDir: string): string | null {
  let dir = startDir;
  for (let i = 0; i < 8; i++) {
    const candidate = join(dir, "packages", "data", "prisma");
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break; // chegou na raiz do disco
    dir = parent;
  }
  return null;
}

export interface AppServices {
  prisma: PrismaClient;
  quiz: QuizService;
  run: RunService;
  auth: AuthService;
  metrics: MetricsService;
  settings: SettingsService;
  levels: LevelService;
  screensaver: ScreensaverService;
}

let services: AppServices | null = null;

/**
 * Resolve o caminho do banco e o exporta em DATABASE_URL antes de o Prisma ser
 * instanciado. O PrismaClient lê DATABASE_URL do ambiente; no app empacotado
 * esse env não existe, então o definimos aqui.
 *
 * Em dev, usa o dev.db do pacote data (mesmo dos testes). Em produção, usará o
 * diretório de dados do usuário (ajuste no lote de empacotamento).
 */
/**
 * Converte um caminho absoluto do sistema em uma URL `file:` que o SQLite/Prisma
 * aceita. No Windows, o caminho usa barras invertidas (C:\Users\...) que quebram
 * a URL. Trocamos por barras normais. Ex.: C:\a\db -> file:C:/a/db
 */
function toFileUrl(absolutePath: string): string {
  return `file:${absolutePath.replace(/\\/g, "/")}`;
}

/**
 * Resolve o caminho ABSOLUTO do arquivo de banco e garante que o diretório e o
 * arquivo existam antes de o Prisma conectar. Retorna a URL `file:` pronta.
 *
 * Não depende de process.env: calcula sempre o caminho, evitando que um .env
 * empacotado com caminho relativo (file:./dev.db) vaze e quebre a conexão.
 */
function resolveDatabasePath(): string {
  const isDev = !!process.env["ELECTRON_RENDERER_URL"];

  // Em dev, procura o pacote data subindo a partir deste módulo (robusto ao cwd).
  // Fallback: process.cwd() (comportamento antigo) se a busca falhar.
  const devPrismaDir = isDev ? findProjectDataDir(__dirname) : null;
  const dbPath = isDev
    ? join(
        devPrismaDir ?? join(process.cwd(), "packages", "data", "prisma"),
        "dev.db",
      )
    : join(app.getPath("userData"), "gamehub.db");

  // Garante o diretório.
  const dir = dbPath.slice(0, Math.max(dbPath.lastIndexOf("\\"), dbPath.lastIndexOf("/")));
  try {
    if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
  } catch (error) {
    console.error("[db] falha ao criar diretório do banco:", dir, error);
  }

  // Cria o arquivo vazio se não existir, para o SQLite ter o que abrir.
  try {
    if (!existsSync(dbPath)) writeFileSync(dbPath, "");
  } catch (error) {
    console.error("[db] falha ao criar arquivo do banco:", dbPath, error);
  }

  const url = toFileUrl(dbPath);
  // Reforço: seta a env TAMBÉM, para cobrir o caso de o Prisma usar env("DATABASE_URL")
  // do schema em vez do override de datasources. Sobrescreve qualquer valor herdado.
  process.env["DATABASE_URL"] = url;
  console.log("[db] caminho do banco:", dbPath);
  console.log("[db] DATABASE_URL:", url);
  return url;
}

/**
 * Garante que o banco tenha o schema (tabelas). No primeiro boot em produção, o
 * banco é criado vazio pelo Prisma ao conectar; precisamos criar as tabelas.
 *
 * Em vez de rodar o engine de migration (frágil no app empacotado), aplicamos
 * diretamente o SQL das migrations que empacotamos em resources/prisma/migrations.
 * Cada migration.sql é executada uma vez. Como as migrations usam CREATE TABLE
 * (sem IF NOT EXISTS), só aplicamos quando o banco ainda não tem a tabela-chave
 * admin_user — ou seja, quando está vazio.
 */
async function ensureSchema(prisma: PrismaClient): Promise<void> {
  // Verifica se a tabela admin_user já existe.
  try {
    const rows = (await prisma.$queryRawUnsafe(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='admin_user'",
    )) as unknown as { name: string }[];
    if (rows.length > 0) return; // schema já aplicado
  } catch (error) {
    console.error("[db] falha ao checar schema:", error);
  }

  // Descobre a pasta de migrations (empacotada em resources/prisma/migrations,
  // ou, em dev, na árvore do projeto).
  const isDev = !!process.env["ELECTRON_RENDERER_URL"];
  const devPrismaDir = isDev ? findProjectDataDir(__dirname) : null;
  const migrationsDir = isDev
    ? join(
        devPrismaDir ?? join(process.cwd(), "packages", "data", "prisma"),
        "migrations",
      )
    : join((process as NodeJS.Process & { resourcesPath: string }).resourcesPath, "prisma", "migrations");

  if (!existsSync(migrationsDir)) {
    console.error("[db] pasta de migrations não encontrada:", migrationsDir);
    return;
  }

  // Cada migration fica numa subpasta com um migration.sql. Ordena por nome
  // (o prefixo de timestamp garante a ordem correta).
  const dirs = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const dir of dirs) {
    const sqlPath = join(migrationsDir, dir, "migration.sql");
    if (!existsSync(sqlPath)) continue;
    const sql = readFileSync(sqlPath, "utf8");
    // Remove linhas de comentário (-- ...) ANTES de dividir. As migrations do
    // Prisma têm comentários como "-- CreateTable" logo antes de cada comando;
    // se filtrássemos por bloco, descartaríamos o comando junto com o comentário.
    const cleaned = sql
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    // Divide em comandos por ';'.
    const statements = cleaned
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const stmt of statements) {
      try {
        await prisma.$executeRawUnsafe(stmt);
      } catch (error) {
        console.error(`[db] erro ao aplicar migration ${dir}:`, error);
      }
    }
  }
  console.log("[db] schema aplicado a partir das migrations.");
}
/** Monta (uma vez) e retorna os serviços do app. */
export function getServices(): AppServices {
  if (services) return services;

  const databaseUrl = resolveDatabasePath();
  // Passa a URL explicitamente ao Prisma (não depende da env, mais robusto no .exe).
  const prisma = getPrisma(databaseUrl);

  const quiz = new QuizService(new PrismaQuizRepository(prisma));
  const run = new RunService(new PrismaRunRepository(prisma));
  const auth = new AuthService(
    new PrismaAdminRepository(prisma),
    new Argon2idHasher(),
  );
  const metrics = new MetricsService(new PrismaMetricsRepository(prisma));
  const settings = new SettingsService(new PrismaSettingsRepository(prisma));
  // Níveis: dependem também do QuizRepository para validar o quiz vinculado.
  const quizRepo = new PrismaQuizRepository(prisma);
  const levels = new LevelService(new PrismaLevelRepository(prisma), quizRepo);
  // Screensaver: índice de vídeos (Prisma) + configurações (Settings) +
  // armazenamento de arquivos em disco (FsVideoStorage, no processo main).
  const screensaver = new ScreensaverService(
    new PrismaScreensaverRepository(prisma),
    new PrismaSettingsRepository(prisma),
    new FsVideoStorage(),
  );

  services = { prisma, quiz, run, auth, metrics, settings, levels, screensaver };
  return services;
}

/**
 * Prepara o banco no boot: resolve o caminho, conecta e garante o schema.
 * Deve ser chamado (e aguardado) no boot do main, antes de registrar handlers.
 */
export async function initializeDatabase(): Promise<void> {
  const { prisma } = getServices();
  await ensureSchema(prisma);
}