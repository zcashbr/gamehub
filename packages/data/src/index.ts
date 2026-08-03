/**
 * Ponto de entrada da camada de dados.
 *
 * Reexporta o Prisma Client e oferece uma factory única de conexão, para que o
 * resto do app nunca instancie o PrismaClient diretamente — centralizar aqui
 * facilita configurar caminho do banco, logging e encerramento limpo.
 *
 * Nota: o schema gera o client em packages/data/generated/client (ver
 * generator no schema.prisma), mas importamos via "@prisma/client", que o
 * Prisma resolve para o client gerado. Isso mantém o build funcionando mesmo
 * antes de `db:generate` rodar, e é a forma canônica de importar.
 *
 * IMPORTANTE (empacotamento): o @prisma/client é CommonJS. Sob ESM puro (como no
 * app empacotado com "type": "module"), `import { PrismaClient }` falha com
 * "does not provide an export named 'PrismaClient'". Por isso importamos o
 * módulo inteiro como default (interop CJS) e extraímos PrismaClient dele em
 * runtime. Os tipos continuam disponíveis via `import type`.
 */

import * as PrismaPkg from "../generated/client/index.js";
import type { PrismaClient as PrismaClientType } from "../generated/client/index.js";

// O client é gerado em packages/data/generated/client (output custom no schema),
// não na node_modules hoisted. Isso permite empacotar o client junto no .exe.
// Namespace import para interop CommonJS→ESM; tipos via import type.
const PrismaClientCtor = PrismaPkg.PrismaClient;

export type PrismaClient = PrismaClientType;
export type { Prisma } from "../generated/client/index.js";

let singleton: PrismaClientType | null = null;

/**
 * Retorna uma instância única (singleton) do PrismaClient. Num app kiosk
 * single-process, uma conexão basta e evita esgotar handles do SQLite.
 *
 * @param datasourceUrl Opcional. Se fornecido, o client usa essa URL de banco
 *   explicitamente (via datasources), em vez de depender da env DATABASE_URL.
 *   Mais robusto no app empacotado, onde o timing da env é incerto.
 */
export function getPrisma(datasourceUrl?: string): PrismaClientType {
  if (!singleton) {
    singleton = datasourceUrl
      ? new PrismaClientCtor({
          datasources: { db: { url: datasourceUrl } },
        } as ConstructorParameters<typeof PrismaClientCtor>[0])
      : new PrismaClientCtor();
  }
  return singleton;
}

/** Encerra a conexão. Chamar no shutdown do app. */
export async function disconnectPrisma(): Promise<void> {
  if (singleton) {
    await singleton.$disconnect();
    singleton = null;
  }
}