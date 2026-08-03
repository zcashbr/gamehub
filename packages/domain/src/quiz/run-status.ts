/**
 * Status de uma partida (run).
 *
 * SQLite não suporta enums no Prisma, então o status é uma String no banco.
 * Este union type dá a mesma segurança de tipo em TypeScript, e a lista
 * RUN_STATUSES permite validar em runtime valores vindos do banco.
 */

export const RUN_STATUSES = ["IN_PROGRESS", "COMPLETED", "ABANDONED"] as const;

export type RunStatus = (typeof RUN_STATUSES)[number];

/** Type guard: confirma se um valor arbitrário é um RunStatus válido. */
export function isRunStatus(value: unknown): value is RunStatus {
  return (
    typeof value === "string" &&
    (RUN_STATUSES as readonly string[]).includes(value)
  );
}