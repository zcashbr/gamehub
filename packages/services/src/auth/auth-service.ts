/**
 * AuthService — autenticação do portal administrativo.
 *
 * Portado e SIMPLIFICADO do ZecQuiz. O ZecQuiz é uma API HTTP multiusuário e usa
 * JWT + refresh tokens (stateless). O GameHub é um app kiosk LOCAL single-process:
 * não precisa de JWT nem tokens distribuídos. A "sessão" do admin vive em memória
 * no processo main do Electron e expira por inatividade.
 *
 * Segurança:
 *   - Senha nunca em claro: só o hash Argon2id é persistido.
 *   - Verificação de senha em tempo ~constante (Argon2id.verify).
 *   - Mensagem de erro genérica no login (não revela se o usuário existe).
 *   - Sessão expira por inatividade; cada ação renova o prazo (sliding window).
 *
 * O hasher é injetado (porta PasswordHasher) para permitir testes sem a lib
 * nativa argon2 e para trocar parâmetros de custo sem tocar a lógica.
 */

import {
  normalizeUsername,
  validatePassword,
  UnauthorizedError,
  ConflictError,
} from "@gamehub/domain";
import { randomUUID } from "node:crypto";
import type {
  AdminRepository,
  AdminRecord,
} from "./admin-repository.js";

/** Porta de hashing de senha. A implementação real usa Argon2id. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
}

/** Uma sessão de admin ativa (em memória). */
export interface AdminSession {
  token: string;
  adminId: string;
  username: string;
  /** Instante em que a sessão expira se não houver atividade. */
  expiresAt: Date;
}

/** Dados públicos de um admin (sem o hash). */
export interface AdminPublic {
  id: string;
  username: string;
  lastLoginAt: Date | null;
}

/** TTL de sessão por inatividade (padrão: 15 minutos). */
const DEFAULT_SESSION_TTL_MS = 15 * 60 * 1000;

export class AuthService {
  private sessions = new Map<string, AdminSession>();

  constructor(
    private readonly admins: AdminRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessionTtlMs: number = DEFAULT_SESSION_TTL_MS,
    /** Injetável para testes determinísticos do relógio. */
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Há algum admin cadastrado? Usado para decidir o fluxo de primeiro setup. */
  async hasAnyAdmin(): Promise<boolean> {
    return (await this.admins.count()) > 0;
  }

  /**
   * Cria um admin. Valida username e senha (domínio), gera o hash Argon2id e
   * persiste. Rejeita username duplicado.
   */
  async createAdmin(
    username: string,
    password: string,
  ): Promise<AdminPublic> {
    const normalized = normalizeUsername(username);
    validatePassword(password);
    const passwordHash = await this.hasher.hash(password);

    const existing = await this.admins.findByUsername(normalized);
    if (existing) {
      throw new ConflictError("Este nome de usuário já existe");
    }

    const created = await this.admins.createAdmin({
      username: normalized,
      passwordHash,
    });
    return this.toPublic(created);
  }

  /**
   * Autentica e abre uma sessão. Mensagem genérica em qualquer falha, para não
   * revelar se o usuário existe. Atualiza lastLoginAt no sucesso.
   */
  async login(username: string, password: string): Promise<AdminSession> {
    // normalizeUsername pode lançar ValidationError para formato inválido;
    // tratamos como credencial inválida para não vazar informação.
    let normalized: string;
    try {
      normalized = normalizeUsername(username);
    } catch {
      throw new UnauthorizedError("Usuário ou senha inválidos");
    }

    const admin = await this.admins.findByUsername(normalized);
    // Mesmo se o admin não existe, ainda chamamos verify contra um hash dummy
    // seria ideal para tempo constante; aqui, por simplicidade local, apenas
    // retornamos a mesma mensagem.
    if (!admin) {
      throw new UnauthorizedError("Usuário ou senha inválidos");
    }

    const valid = await this.hasher
      .verify(admin.passwordHash, password)
      .catch(() => false);
    if (!valid) {
      throw new UnauthorizedError("Usuário ou senha inválidos");
    }

    const at = this.now();
    await this.admins.touchLastLogin(admin.id, at);
    return this.openSession(admin, at);
  }

  /**
   * Valida um token de sessão. Se válido e não expirado, RENOVA o prazo
   * (sliding window) e retorna a sessão. Caso contrário, lança Unauthorized.
   */
  requireSession(token: string | undefined): AdminSession {
    if (!token) throw new UnauthorizedError("Sessão ausente");
    const session = this.sessions.get(token);
    if (!session) throw new UnauthorizedError("Sessão inválida");

    const now = this.now();
    if (session.expiresAt.getTime() <= now.getTime()) {
      this.sessions.delete(token);
      throw new UnauthorizedError("Sessão expirada");
    }

    // Sliding window: cada uso renova o prazo de inatividade.
    session.expiresAt = new Date(now.getTime() + this.sessionTtlMs);
    return session;
  }

  /** Encerra uma sessão (logout). Idempotente. */
  logout(token: string | undefined): void {
    if (token) this.sessions.delete(token);
  }

  /** Remove sessões expiradas. Pode ser chamado periodicamente. */
  pruneExpiredSessions(): void {
    const now = this.now().getTime();
    for (const [token, session] of this.sessions) {
      if (session.expiresAt.getTime() <= now) {
        this.sessions.delete(token);
      }
    }
  }

  async getAdmin(id: string): Promise<AdminPublic> {
    const admin = await this.admins.findById(id);
    if (!admin) throw new UnauthorizedError();
    return this.toPublic(admin);
  }

  // --- privados ---

  private openSession(admin: AdminRecord, at: Date): AdminSession {
    const token = this.generateToken();
    const session: AdminSession = {
      token,
      adminId: admin.id,
      username: admin.username,
      expiresAt: new Date(at.getTime() + this.sessionTtlMs),
    };
    this.sessions.set(token, session);
    return session;
  }

  private generateToken(): string {
    // Token opaco aleatório (UUID v4). Suficiente para uma sessão local em
    // memória; não é persistido nem transmitido pela rede.
    return randomUUID();
  }

  private toPublic(admin: AdminRecord): AdminPublic {
    return {
      id: admin.id,
      username: admin.username,
      lastLoginAt: admin.lastLoginAt,
    };
  }
}