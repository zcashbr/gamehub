/**
 * Contrato de persistência de configurações do app (key-value).
 *
 * Guarda pares chave→valor na tabela app_setting. O SettingsService dá uma
 * camada tipada por cima (ex.: isWalletCaptureEnabled).
 */

export interface SettingsRepository {
  /** Lê o valor de uma chave, ou null se não existir. */
  get(key: string): Promise<string | null>;
  /** Grava (cria ou atualiza) o valor de uma chave. */
  set(key: string, value: string): Promise<void>;
}