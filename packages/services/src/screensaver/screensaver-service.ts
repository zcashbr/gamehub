/**
 * ScreensaverService — protetor de tela em vídeo (modo stand-by).
 *
 * Responsável por:
 *  - CONFIGURAÇÕES (guardadas no AppSetting via SettingsRepository):
 *      screensaver_enabled   (liga/desliga o recurso)
 *      screensaver_idle_sec  (segundos de inatividade até ligar)
 *      screensaver_mode      ("sequential" | "random")
 *      screensaver_muted     (mudo ou com som)
 *  - VÍDEOS: adicionar (copia o arquivo para a pasta e indexa), listar,
 *    reordenar e remover (apaga o arquivo do disco).
 *
 * O binário do vídeo NUNCA vai para o banco: fica em disco. A cópia/remoção do
 * arquivo é delegada a um VideoStorage (abstração testável), para o serviço não
 * importar `fs` diretamente e continuar unitariamente testável.
 */

import { ValidationError, NotFoundError } from "@gamehub/domain";
import type { SettingsRepository } from "../settings/settings-repository.js";
import type {
  ScreensaverRepository,
  ScreensaverVideoRecord,
} from "./screensaver-repository.js";

/** Abstração de armazenamento do arquivo de vídeo em disco. */
export interface VideoStorage {
  /**
   * Copia o arquivo de origem (caminho absoluto escolhido pelo admin) para a
   * pasta de vídeos e retorna o NOME do arquivo salvo (não o caminho completo).
   * A implementação real gera um nome único e preserva a extensão.
   */
  saveFrom(sourcePath: string): Promise<string>;
  /** Apaga um arquivo de vídeo da pasta pelo nome. Silencioso se não existir. */
  remove(fileName: string): Promise<void>;
}

/** Modo de reprodução do screensaver. */
export type ScreensaverMode = "sequential" | "random";

/** Configuração completa do screensaver (para o admin e para o player). */
export interface ScreensaverConfig {
  enabled: boolean;
  idleSec: number;
  mode: ScreensaverMode;
  muted: boolean;
}

/** Chaves de configuração do screensaver no AppSetting. */
export const ScreensaverKeys = {
  enabled: "screensaver_enabled",
  idleSec: "screensaver_idle_sec",
  mode: "screensaver_mode",
  muted: "screensaver_muted",
} as const;

/** Defaults quando nada foi configurado ainda. */
const DEFAULTS: ScreensaverConfig = {
  enabled: false, // começa desligado; o admin liga quando tiver vídeos
  idleSec: 60,
  mode: "sequential",
  muted: true, // mudo por padrão (mais seguro para o ambiente do evento)
};

const MIN_IDLE_SEC = 5;
const MAX_IDLE_SEC = 3600;

export class ScreensaverService {
  constructor(
    private readonly videos: ScreensaverRepository,
    private readonly settings: SettingsRepository,
    private readonly storage: VideoStorage,
  ) {}

  // --- Configurações ---

  async getConfig(): Promise<ScreensaverConfig> {
    const [enabled, idleSec, mode, muted] = await Promise.all([
      this.settings.get(ScreensaverKeys.enabled),
      this.settings.get(ScreensaverKeys.idleSec),
      this.settings.get(ScreensaverKeys.mode),
      this.settings.get(ScreensaverKeys.muted),
    ]);
    return {
      enabled: enabled === null ? DEFAULTS.enabled : enabled === "true",
      idleSec: idleSec === null ? DEFAULTS.idleSec : this.clampIdle(Number(idleSec)),
      mode: mode === "random" ? "random" : "sequential",
      muted: muted === null ? DEFAULTS.muted : muted === "true",
    };
  }

  async updateConfig(patch: Partial<ScreensaverConfig>): Promise<ScreensaverConfig> {
    if (patch.enabled !== undefined) {
      await this.settings.set(ScreensaverKeys.enabled, patch.enabled ? "true" : "false");
    }
    if (patch.idleSec !== undefined) {
      const clamped = this.clampIdle(patch.idleSec);
      await this.settings.set(ScreensaverKeys.idleSec, String(clamped));
    }
    if (patch.mode !== undefined) {
      const mode: ScreensaverMode = patch.mode === "random" ? "random" : "sequential";
      await this.settings.set(ScreensaverKeys.mode, mode);
    }
    if (patch.muted !== undefined) {
      await this.settings.set(ScreensaverKeys.muted, patch.muted ? "true" : "false");
    }
    return this.getConfig();
  }

  // --- Vídeos ---

  async listVideos(): Promise<ScreensaverVideoRecord[]> {
    return this.videos.listVideos();
  }

  /**
   * Adiciona um vídeo: copia o arquivo de origem para a pasta e cria o índice.
   * Valida a extensão (.mp4) antes de tocar em disco.
   */
  async addVideo(sourcePath: string, originalName: string): Promise<ScreensaverVideoRecord> {
    const name = (originalName ?? "").trim();
    if (!name) throw new ValidationError("Nome do arquivo inválido.");
    if (!/\.mp4$/i.test(name)) {
      throw new ValidationError("Apenas arquivos MP4 (H.264) são aceitos.");
    }
    const fileName = await this.storage.saveFrom(sourcePath);
    return this.videos.createVideo({ fileName, label: name });
  }

  async removeVideo(id: string): Promise<void> {
    const video = await this.videos.findVideo(id);
    if (!video) throw new NotFoundError("Vídeo");
    // Apaga o registro e depois o arquivo (nesta ordem: se o arquivo falhar em
    // sumir, ao menos não fica um registro órfão apontando para lixo).
    await this.videos.deleteVideo(id);
    await this.storage.remove(video.fileName);
  }

  async reorderVideos(orderedIds: string[]): Promise<ScreensaverVideoRecord[]> {
    const current = await this.videos.listVideos();
    if (orderedIds.length !== current.length) {
      throw new ValidationError(
        "A reordenação precisa conter todos os vídeos, sem repetição.",
      );
    }
    const ids = new Set(current.map((v) => v.id));
    const seen = new Set<string>();
    for (const id of orderedIds) {
      if (!ids.has(id)) throw new ValidationError(`Vídeo desconhecido: ${id}`);
      if (seen.has(id)) throw new ValidationError("Há ids repetidos na reordenação.");
      seen.add(id);
    }
    return this.videos.reorderVideos(orderedIds);
  }

  // --- helpers ---

  private clampIdle(value: number): number {
    if (!Number.isFinite(value)) return DEFAULTS.idleSec;
    return Math.min(MAX_IDLE_SEC, Math.max(MIN_IDLE_SEC, Math.floor(value)));
  }
}