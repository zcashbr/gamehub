/**
 * Contrato de persistência dos VÍDEOS do protetor de tela.
 *
 * IMPORTANTE: o binário do vídeo NÃO vive no banco. Ele é copiado para uma pasta
 * em disco (userData/screensaver/) e aqui guardamos só o índice: nome do arquivo
 * salvo, rótulo original e ordem. Isso mantém o banco leve e o backup WAL-safe.
 *
 * Mesma filosofia dos demais repositórios: o serviço depende desta interface,
 * não do Prisma.
 */

/** Um vídeo persistido (índice — o arquivo está em disco). */
export interface ScreensaverVideoRecord {
  id: string;
  /** Nome do arquivo salvo na pasta de vídeos (ex.: "a1b2c3.mp4"). */
  fileName: string;
  /** Nome original do arquivo enviado (ex.: "institucional.mp4"), para exibição. */
  label: string;
  /** Ordem de reprodução (0,1,2...). */
  position: number;
}

export interface CreateScreensaverVideoInput {
  fileName: string;
  label: string;
  /** Se omitido, entra no fim da lista. */
  position?: number;
}

export interface ScreensaverRepository {
  /** Lista os vídeos ordenados por posição. */
  listVideos(): Promise<ScreensaverVideoRecord[]>;

  findVideo(id: string): Promise<ScreensaverVideoRecord | null>;

  /** Cria o registro de um vídeo (o arquivo já foi copiado para a pasta). */
  createVideo(
    input: CreateScreensaverVideoInput,
  ): Promise<ScreensaverVideoRecord>;

  /** Remove o registro (o serviço apaga o arquivo do disco separadamente). */
  deleteVideo(id: string): Promise<void>;

  /**
   * Reordena TODOS os vídeos conforme a lista de ids. Atômico e à prova do índice
   * único de posição (mesma técnica de duas fases dos níveis).
   */
  reorderVideos(orderedIds: string[]): Promise<ScreensaverVideoRecord[]>;
}