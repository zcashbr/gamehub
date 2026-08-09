/**
 * Implementação Prisma do ScreensaverRepository.
 *
 * A coluna `position` tem índice único (ver schema), então o reorder usa a mesma
 * técnica de duas fases dos níveis: primeiro move para uma faixa temporária
 * negativa, depois reatribui 0,1,2... — tudo numa transação.
 */

import type { PrismaClient, Prisma } from "@gamehub/data";
import type {
  ScreensaverRepository,
  ScreensaverVideoRecord,
  CreateScreensaverVideoInput,
} from "./screensaver-repository.js";

interface VideoRow {
  id: string;
  fileName: string;
  label: string;
  position: number;
}

export class PrismaScreensaverRepository implements ScreensaverRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listVideos(): Promise<ScreensaverVideoRecord[]> {
    const rows = (await this.prisma.screensaverVideo.findMany({
      orderBy: { position: "asc" },
    })) as unknown as VideoRow[];
    return rows.map((r) => this.toRecord(r));
  }

  async findVideo(id: string): Promise<ScreensaverVideoRecord | null> {
    const row = (await this.prisma.screensaverVideo.findUnique({
      where: { id },
    })) as unknown as VideoRow | null;
    return row ? this.toRecord(row) : null;
  }

  async createVideo(
    input: CreateScreensaverVideoInput,
  ): Promise<ScreensaverVideoRecord> {
    const position = input.position ?? (await this.nextPosition());
    const created = (await this.prisma.screensaverVideo.create({
      data: {
        fileName: input.fileName,
        label: input.label,
        position,
      },
    })) as unknown as VideoRow;
    return this.toRecord(created);
  }

  async deleteVideo(id: string): Promise<void> {
    await this.prisma.screensaverVideo.delete({ where: { id } });
  }

  async reorderVideos(
    orderedIds: string[],
  ): Promise<ScreensaverVideoRecord[]> {
    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Fase 1: faixa temporária negativa (sem colisão no unique).
      for (let i = 0; i < orderedIds.length; i++) {
        await tx.screensaverVideo.update({
          where: { id: orderedIds[i] },
          data: { position: -(i + 1) },
        });
      }
      // Fase 2: posições finais 0,1,2...
      for (let i = 0; i < orderedIds.length; i++) {
        await tx.screensaverVideo.update({
          where: { id: orderedIds[i] },
          data: { position: i },
        });
      }
    });
    return this.listVideos();
  }

  private async nextPosition(): Promise<number> {
    const top = await this.prisma.screensaverVideo.findFirst({
      orderBy: { position: "desc" },
      select: { position: true },
    });
    return top ? top.position + 1 : 0;
  }

  private toRecord(row: VideoRow): ScreensaverVideoRecord {
    return {
      id: row.id,
      fileName: row.fileName,
      label: row.label,
      position: row.position,
    };
  }
}