import { describe, it, expect, beforeEach } from "vitest";
import { AuthService } from "./auth-service.js";
import {
  InMemoryAdminRepository,
  FakeHasher,
} from "./in-memory-admin-repository.js";
import { ConflictError, UnauthorizedError, ValidationError } from "@gamehub/domain";

describe("AuthService", () => {
  let repo: InMemoryAdminRepository;
  let service: AuthService;
  let clock: { current: Date };

  beforeEach(() => {
    repo = new InMemoryAdminRepository();
    clock = { current: new Date("2026-01-01T12:00:00Z") };
    // TTL de 10 minutos, relógio controlável.
    service = new AuthService(repo, new FakeHasher(), 10 * 60 * 1000, () => clock.current);
  });

  function advance(ms: number) {
    clock.current = new Date(clock.current.getTime() + ms);
  }

  describe("createAdmin", () => {
    it("cria admin com username normalizado", async () => {
      const admin = await service.createAdmin("  Admin  ", "senhaForte1");
      expect(admin.username).toBe("admin");
      expect(await service.hasAnyAdmin()).toBe(true);
    });

    it("rejeita username inválido", async () => {
      await expect(service.createAdmin("ab", "senhaForte1")).rejects.toThrow(
        ValidationError,
      );
    });

    it("rejeita senha curta", async () => {
      await expect(service.createAdmin("admin", "curta")).rejects.toThrow(
        ValidationError,
      );
    });

    it("rejeita username duplicado", async () => {
      await service.createAdmin("admin", "senhaForte1");
      await expect(
        service.createAdmin("ADMIN", "outraSenha2"),
      ).rejects.toThrow(ConflictError);
    });

    it("não guarda a senha em claro (usa o hasher)", async () => {
      await service.createAdmin("admin", "senhaForte1");
      const stored = await repo.findByUsername("admin");
      // O que é persistido é o hash, não a senha digitada.
      expect(stored?.passwordHash).toBe("fake$senhaForte1");
      expect(stored?.passwordHash).not.toBe("senhaForte1");
    });
  });

  describe("login", () => {
    beforeEach(async () => {
      await service.createAdmin("admin", "senhaForte1");
    });

    it("autentica com credenciais corretas e abre sessão", async () => {
      const session = await service.login("admin", "senhaForte1");
      expect(session.token).toBeTruthy();
      expect(session.username).toBe("admin");
      expect(session.expiresAt.getTime()).toBeGreaterThan(clock.current.getTime());
    });

    it("aceita username com caixa/espaços diferentes", async () => {
      const session = await service.login("  ADMIN ", "senhaForte1");
      expect(session.username).toBe("admin");
    });

    it("rejeita senha errada com mensagem genérica", async () => {
      await expect(service.login("admin", "errada9999")).rejects.toThrow(
        /Usuário ou senha inválidos/,
      );
    });

    it("rejeita usuário inexistente com a MESMA mensagem", async () => {
      await expect(service.login("naoexiste", "senhaForte1")).rejects.toThrow(
        /Usuário ou senha inválidos/,
      );
    });

    it("atualiza lastLoginAt no sucesso", async () => {
      await service.login("admin", "senhaForte1");
      const stored = await repo.findByUsername("admin");
      expect(stored?.lastLoginAt).toEqual(clock.current);
    });
  });

  describe("sessão", () => {
    let token: string;
    beforeEach(async () => {
      await service.createAdmin("admin", "senhaForte1");
      token = (await service.login("admin", "senhaForte1")).token;
    });

    it("requireSession aceita token válido", () => {
      const session = service.requireSession(token);
      expect(session.username).toBe("admin");
    });

    it("requireSession renova o prazo (sliding window)", () => {
      advance(5 * 60 * 1000); // 5 min depois
      const session = service.requireSession(token);
      // Novo prazo = agora + TTL (10 min).
      expect(session.expiresAt.getTime()).toBe(
        clock.current.getTime() + 10 * 60 * 1000,
      );
    });

    it("requireSession rejeita após expirar por inatividade", () => {
      advance(11 * 60 * 1000); // passou do TTL de 10 min
      expect(() => service.requireSession(token)).toThrow(/expirada/);
    });

    it("requireSession rejeita token ausente ou inválido", () => {
      expect(() => service.requireSession(undefined)).toThrow(UnauthorizedError);
      expect(() => service.requireSession("inexistente")).toThrow(
        UnauthorizedError,
      );
    });

    it("logout encerra a sessão", () => {
      service.logout(token);
      expect(() => service.requireSession(token)).toThrow(UnauthorizedError);
    });

    it("pruneExpiredSessions remove sessões vencidas", () => {
      advance(11 * 60 * 1000);
      service.pruneExpiredSessions();
      expect(() => service.requireSession(token)).toThrow(/inválida|expirada/);
    });
  });
});