/**
 * Implementação Prisma do LevelRepository.
 *
 * Ponto delicado: a coluna `position` tem índice ÚNICO no banco. Isso impede
 * fazer swaps diretos (UPDATE a=1, b=0 colide no meio). Por isso o reorder usa
 * DUAS FASES dentro de uma transação:
 *   1. Move todas as posições para uma faixa temporária negativa (sem colisão).
 *   2. Reatribui as posições finais 0,1,2... na ordem pedida.
 * O createLevel também respeita o unique calculando a próxima posição livre.
 */

import type { PrismaClient, Prisma } from "@gamehub/data";
import { ValidationError } from "@gamehub/domain";
import type {
  LevelRepository,
  LevelRecord,
  CreateLevelInput,
  UpdateLevelInput,
} from "./level-repository.js";

/** Linha do banco + agregados que montamos no include. */
interface LevelRow {
  id: string;
  label: string;
  position: number;
  isEnabled: boolean;
  quizId: string;
  quiz: {
    title: string;
    _count: { questions: number };
  };
}

export class PrismaLevelRepository implements LevelRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private readonly include = {
    quiz: {
      select: {
        title: true,
        _count: { select: { questions: true } },
      },
    },
  } as const;

  async listLevels(): Promise<LevelRecord[]> {
    const rows = (await this.prisma.quizLevel.findMany({
      orderBy: { position: "asc" },
      include: this.include,
    })) as unknown as LevelRow[];
    return rows.map((r) => this.toRecord(r));
  }

  async listPlayableLevels(): Promise<LevelRecord[]> {
    const rows = (await this.prisma.quizLevel.findMany({
      where: {
        isEnabled: true,
        quiz: { questions: { some: {} } }, // pelo menos uma pergunta
      },
      orderBy: { position: "asc" },
      include: this.include,
    })) as unknown as LevelRow[];
    return rows.map((r) => this.toRecord(r));
  }

  async findLevel(levelId: string): Promise<LevelRecord | null> {
    const row = (await this.prisma.quizLevel.findUnique({
      where: { id: levelId },
      include: this.include,
    })) as unknown as LevelRow | null;
    return row ? this.toRecord(row) : null;
  }

  async createLevel(input: CreateLevelInput): Promise<LevelRecord> {
    // Calcula a próxima posição livre se não vier explícita.
    const nextPosition =
      input.position ?? (await this.nextPosition());

    try {
      const created = (await this.prisma.quizLevel.create({
        data: {
          label: input.label,
          quizId: input.quizId,
          position: nextPosition,
          isEnabled: input.isEnabled ?? true,
        },
        include: this.include,
      })) as unknown as LevelRow;
      return this.toRecord(created);
    } catch (error) {
      // Viola o unique(quizId): este quiz já é usado por outro nível.
      if (this.isUniqueViolation(error)) {
        throw new ValidationError(
          "Este quiz já está vinculado a outro nível. Cada quiz pode ser usado por um único nível.",
        );
      }
      throw error;
    }
  }

  async updateLevel(
    levelId: string,
    input: UpdateLevelInput,
  ): Promise<LevelRecord> {
    try {
      const updated = (await this.prisma.quizLevel.update({
        where: { id: levelId },
        data: {
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(input.quizId !== undefined ? { quizId: input.quizId } : {}),
          ...(input.isEnabled !== undefined
            ? { isEnabled: input.isEnabled }
            : {}),
        },
        include: this.include,
      })) as unknown as LevelRow;
      return this.toRecord(updated);
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ValidationError(
          "Este quiz já está vinculado a outro nível. Cada quiz pode ser usado por um único nível.",
        );
      }
      throw error;
    }
  }

  async deleteLevel(levelId: string): Promise<void> {
    await this.prisma.quizLevel.delete({ where: { id: levelId } });
  }

  async reorderLevels(orderedIds: string[]): Promise<LevelRecord[]> {
    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Fase 1: joga tudo para uma faixa temporária negativa, sem colisão com o
      // índice único. Usamos -(index+1) para manter cada um distinto.
      for (let i = 0; i < orderedIds.length; i++) {
        await tx.quizLevel.update({
          where: { id: orderedIds[i] },
          data: { position: -(i + 1) },
        });
      }
      // Fase 2: reatribui as posições finais 0,1,2... na ordem pedida.
      for (let i = 0; i < orderedIds.length; i++) {
        await tx.quizLevel.update({
          where: { id: orderedIds[i] },
          data: { position: i },
        });
      }
    });
    return this.listLevels();
  }

  // --- helpers ---

  private async nextPosition(): Promise<number> {
    const top = await this.prisma.quizLevel.findFirst({
      orderBy: { position: "desc" },
      select: { position: true },
    });
    return top ? top.position + 1 : 0;
  }

  private isUniqueViolation(error: unknown): boolean {
    // Prisma lança P2002 em violação de unique. Checamos pelo code sem acoplar
    // ao tipo (o namespace Prisma.PrismaClientKnownRequestError nem sempre é
    // reexportado de forma estável no client custom).
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    );
  }

  private toRecord(row: LevelRow): LevelRecord {
    return {
      id: row.id,
      label: row.label,
      position: row.position,
      isEnabled: row.isEnabled,
      quizId: row.quizId,
      quizTitle: row.quiz.title,
      questionCount: row.quiz._count.questions,
    };
  }
}