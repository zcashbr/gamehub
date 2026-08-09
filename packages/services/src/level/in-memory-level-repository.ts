/**
 * Implementação em memória do LevelRepository (testes e paridade de comportamento
 * com o Prisma). Espelha as regras: unique(quizId), unique(position), reorder
 * atômico e listPlayableLevels (habilitado + com perguntas).
 *
 * Recebe um "provedor de quiz" simples para resolver título e contagem de
 * perguntas, evitando acoplar ao QuizRepository inteiro nos testes.
 */

import { ValidationError } from "@gamehub/domain";
import type {
  LevelRepository,
  LevelRecord,
  CreateLevelInput,
  UpdateLevelInput,
} from "./level-repository.js";

interface StoredLevel {
  id: string;
  label: string;
  position: number;
  isEnabled: boolean;
  quizId: string;
}

/** Info mínima de quiz que o repositório em memória precisa para montar o record. */
export interface QuizInfoProvider {
  getQuizInfo(
    quizId: string,
  ): { title: string; questionCount: number } | null;
}

export class InMemoryLevelRepository implements LevelRepository {
  private store: StoredLevel[] = [];
  private seq = 0;

  constructor(private readonly quizInfo: QuizInfoProvider) {}

  async listLevels(): Promise<LevelRecord[]> {
    return [...this.store]
      .sort((a, b) => a.position - b.position)
      .map((l) => this.toRecord(l));
  }

  async listPlayableLevels(): Promise<LevelRecord[]> {
    return (await this.listLevels()).filter(
      (l) => l.isEnabled && l.questionCount > 0,
    );
  }

  async findLevel(levelId: string): Promise<LevelRecord | null> {
    const l = this.store.find((x) => x.id === levelId);
    return l ? this.toRecord(l) : null;
  }

  async createLevel(input: CreateLevelInput): Promise<LevelRecord> {
    if (this.store.some((l) => l.quizId === input.quizId)) {
      throw new ValidationError(
        "Este quiz já está vinculado a outro nível. Cada quiz pode ser usado por um único nível.",
      );
    }
    const position =
      input.position ??
      (this.store.length === 0
        ? 0
        : Math.max(...this.store.map((l) => l.position)) + 1);
    if (this.store.some((l) => l.position === position)) {
      throw new ValidationError("Já existe um nível nessa posição.");
    }
    const level: StoredLevel = {
      id: `level_${++this.seq}`,
      label: input.label,
      quizId: input.quizId,
      position,
      isEnabled: input.isEnabled ?? true,
    };
    this.store.push(level);
    return this.toRecord(level);
  }

  async updateLevel(
    levelId: string,
    input: UpdateLevelInput,
  ): Promise<LevelRecord> {
    const level = this.store.find((l) => l.id === levelId);
    if (!level) throw new ValidationError("Nível não encontrado.");
    if (
      input.quizId !== undefined &&
      input.quizId !== level.quizId &&
      this.store.some((l) => l.quizId === input.quizId)
    ) {
      throw new ValidationError(
        "Este quiz já está vinculado a outro nível. Cada quiz pode ser usado por um único nível.",
      );
    }
    if (input.label !== undefined) level.label = input.label;
    if (input.quizId !== undefined) level.quizId = input.quizId;
    if (input.isEnabled !== undefined) level.isEnabled = input.isEnabled;
    return this.toRecord(level);
  }

  async deleteLevel(levelId: string): Promise<void> {
    this.store = this.store.filter((l) => l.id !== levelId);
  }

  async reorderLevels(orderedIds: string[]): Promise<LevelRecord[]> {
    orderedIds.forEach((id, index) => {
      const level = this.store.find((l) => l.id === id);
      if (level) level.position = index;
    });
    return this.listLevels();
  }

  private toRecord(l: StoredLevel): LevelRecord {
    const info = this.quizInfo.getQuizInfo(l.quizId);
    return {
      id: l.id,
      label: l.label,
      position: l.position,
      isEnabled: l.isEnabled,
      quizId: l.quizId,
      quizTitle: info?.title ?? "(quiz removido)",
      questionCount: info?.questionCount ?? 0,
    };
  }
}