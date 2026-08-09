/**
 * SettingsService — configurações do app, tipadas por cima do key-value.
 *
 * Cada configuração tem uma chave e um default. Os valores são guardados como
 * string (o app_setting é key-value texto); aqui convertemos para/de boolean.
 */

import type { SettingsRepository } from "./settings-repository.js";

/** Chaves de configuração conhecidas. */
export const SettingKeys = {
  walletCaptureEnabled: "wallet_capture_enabled",
  rankingSplitByLevel: "ranking_split_by_level",
} as const;

export class SettingsService {
  constructor(private readonly repo: SettingsRepository) {}

  /**
   * Se a captura de carteira Zcash está habilitada. Default: true (mantém o
   * comportamento atual quando nada foi configurado ainda).
   */
  async isWalletCaptureEnabled(): Promise<boolean> {
    const value = await this.repo.get(SettingKeys.walletCaptureEnabled);
    if (value === null) return true; // default
    return value === "true";
  }

  async setWalletCaptureEnabled(enabled: boolean): Promise<void> {
    await this.repo.set(
      SettingKeys.walletCaptureEnabled,
      enabled ? "true" : "false",
    );
  }

  /**
   * Se o ranking deve ser SEPARADO por nível (abas por nível na tela de
   * ranking). Default: false (mantém o ranking único, comportamento atual).
   */
  async isRankingSplitByLevel(): Promise<boolean> {
    const value = await this.repo.get(SettingKeys.rankingSplitByLevel);
    if (value === null) return false; // default: ranking único
    return value === "true";
  }

  async setRankingSplitByLevel(enabled: boolean): Promise<void> {
    await this.repo.set(
      SettingKeys.rankingSplitByLevel,
      enabled ? "true" : "false",
    );
  }
}