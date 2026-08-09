/**
 * LevelService — gestão dos níveis apresentados na tela inicial.
 *
 * Cada nível aponta para UM quiz existente (regra "um quiz = um nível"). O
 * serviço valida entradas (rótulo não vazio, quiz existente) e delega a
 * persistência ao LevelRepository. A reordenação transacional vive no
 * repositório, porque depende do índice único de posição do banco.
 */

import { ValidationError, NotFoundError } from "@gamehub/domain";
import type {
  LevelRepository,
  LevelRecord,
} from "./level-repository.js";
import type { QuizRepository } from "../quiz/quiz-repository.js";

const MAX_LABEL_LEN = 40;

export interface CreateLevelRequest {
  label: string;
  quizId: string;
  isEnabled?: boolean;
}

export interface UpdateLevelRequest {
  label?: string;
  quizId?: string;
  isEnabled?: boolean;
}

export class LevelService {
  constructor(
    private readonly levels: LevelRepository,
    private readonly quizzes: QuizRepository,
  ) {}

  /** Todos os níveis (admin). */
  async listLevels(): Promise<LevelRecord[]> {
    return this.levels.listLevels();
  }

  /**
   * Níveis jogáveis para a tela inicial: habilitados E com quiz que tem ao menos
   * uma pergunta. Um nível apontando para um quiz vazio não aparece (evita o
   * jogador escolher um nível que quebraria ao iniciar).
   */
  async listPlayableLevels(): Promise<LevelRecord[]> {
    return this.levels.listPlayableLevels();
  }

  async createLevel(request: CreateLevelRequest): Promise<LevelRecord> {
    const label = this.cleanLabel(request.label);
    await this.assertQuizExists(request.quizId);
    return this.levels.createLevel({
      label,
      quizId: request.quizId,
      isEnabled: request.isEnabled ?? true,
    });
  }

  async updateLevel(
    levelId: string,
    request: UpdateLevelRequest,
  ): Promise<LevelRecord> {
    const existing = await this.levels.findLevel(levelId);
    if (!existing) throw new NotFoundError("Nível");

    const patch: UpdateLevelRequest = {};
    if (request.label !== undefined) patch.label = this.cleanLabel(request.label);
    if (request.quizId !== undefined) {
      await this.assertQuizExists(request.quizId);
      patch.quizId = request.quizId;
    }
    if (request.isEnabled !== undefined) patch.isEnabled = request.isEnabled;

    return this.levels.updateLevel(levelId, patch);
  }

  async deleteLevel(levelId: string): Promise<void> {
    const existing = await this.levels.findLevel(levelId);
    if (!existing) throw new NotFoundError("Nível");
    await this.levels.deleteLevel(levelId);
  }

  /**
   * Reordena os níveis. Recebe a lista de ids na ordem desejada; valida que ela
   * corresponde exatamente ao conjunto atual (nem falta nem sobra id) antes de
   * aplicar, para não corromper as posições.
   */
  async reorderLevels(orderedIds: string[]): Promise<LevelRecord[]> {
    const current = await this.levels.listLevels();
    const currentIds = new Set(current.map((l) => l.id));
    if (orderedIds.length !== current.length) {
      throw new ValidationError(
        "A lista de reordenação precisa conter todos os níveis, sem repetição.",
      );
    }
    const seen = new Set<string>();
    for (const id of orderedIds) {
      if (!currentIds.has(id)) {
        throw new ValidationError(`Nível desconhecido na reordenação: ${id}`);
      }
      if (seen.has(id)) {
        throw new ValidationError("Há ids repetidos na reordenação.");
      }
      seen.add(id);
    }
    return this.levels.reorderLevels(orderedIds);
  }

  // --- helpers ---

  private cleanLabel(raw: string): string {
    const label = (raw ?? "").trim();
    if (label.length === 0) {
      throw new ValidationError("O rótulo do nível não pode ficar vazio.");
    }
    if (label.length > MAX_LABEL_LEN) {
      throw new ValidationError(
        `O rótulo do nível é muito longo (máx. ${MAX_LABEL_LEN} caracteres).`,
      );
    }
    return label;
  }

  private async assertQuizExists(quizId: string): Promise<void> {
    const quiz = await this.quizzes.findQuiz(quizId);
    if (!quiz) throw new NotFoundError("Quiz");
  }
}