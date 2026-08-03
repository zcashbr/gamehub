import { describe, it, expect, beforeEach } from "vitest";
import { SettingsService } from "./settings-service.js";
import { InMemorySettingsRepository } from "./settings-implementations.js";

describe("SettingsService", () => {
  let repo: InMemorySettingsRepository;
  let service: SettingsService;

  beforeEach(() => {
    repo = new InMemorySettingsRepository();
    service = new SettingsService(repo);
  });

  it("captura de carteira é habilitada por padrão (sem config)", async () => {
    expect(await service.isWalletCaptureEnabled()).toBe(true);
  });

  it("desabilita e persiste a captura de carteira", async () => {
    await service.setWalletCaptureEnabled(false);
    expect(await service.isWalletCaptureEnabled()).toBe(false);
  });

  it("reabilita a captura de carteira", async () => {
    await service.setWalletCaptureEnabled(false);
    await service.setWalletCaptureEnabled(true);
    expect(await service.isWalletCaptureEnabled()).toBe(true);
  });

  it("persiste como string no repositório", async () => {
    await service.setWalletCaptureEnabled(false);
    expect(await repo.get("wallet_capture_enabled")).toBe("false");
  });
});