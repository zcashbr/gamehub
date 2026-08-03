/**
 * Implementação em memória do AdminRepository, para testes sem banco.
 */

import type {
  AdminRepository,
  AdminRecord,
  CreateAdminInput,
} from "./admin-repository.js";

let counter = 0;

export class InMemoryAdminRepository implements AdminRepository {
  private byId = new Map<string, AdminRecord>();

  async createAdmin(input: CreateAdminInput): Promise<AdminRecord> {
    // Simula o unique constraint do username.
    for (const admin of this.byId.values()) {
      if (admin.username === input.username) {
        const err = new Error("unique constraint");
        (err as { code?: string }).code = "P2002";
        throw err;
      }
    }
    counter += 1;
    const record: AdminRecord = {
      id: `admin_${counter}`,
      username: input.username,
      passwordHash: input.passwordHash,
      createdAt: new Date(),
      lastLoginAt: null,
    };
    this.byId.set(record.id, record);
    return { ...record };
  }

  async findByUsername(username: string): Promise<AdminRecord | null> {
    for (const admin of this.byId.values()) {
      if (admin.username === username) return { ...admin };
    }
    return null;
  }

  async findById(id: string): Promise<AdminRecord | null> {
    const admin = this.byId.get(id);
    return admin ? { ...admin } : null;
  }

  async touchLastLogin(id: string, at: Date): Promise<void> {
    const admin = this.byId.get(id);
    if (admin) admin.lastLoginAt = at;
  }

  async count(): Promise<number> {
    return this.byId.size;
  }
}

/**
 * Hasher fake para testes: não usa Argon2id (que é lento e nativo). Apenas
 * prefixa a senha, o suficiente para exercitar a lógica do AuthService de forma
 * rápida e determinística. NUNCA usar em produção.
 */
export class FakeHasher {
  async hash(password: string): Promise<string> {
    return `fake$${password}`;
  }
  async verify(hash: string, password: string): Promise<boolean> {
    return hash === `fake$${password}`;
  }
}