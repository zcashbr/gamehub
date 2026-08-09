/**
 * Contrato de persistência dos NÍVEIS da tela inicial (Fácil / Médio / Difícil,
 * com quantidade e nomes livres).
 *
 * Mesma filosofia dos outros repositórios: o LevelService depende desta
 * interface, não do Prisma. Assim dá para testar sem banco (InMemory) e trocar
 * a implementação sem tocar na lógica.
 *
 * Distinção importante: um NÍVEL é apenas a apresentação na tela inicial —
 * aponta para UM quiz existente. Não interfere no registro de partidas; o
 * ranking por nível é derivado do quiz vinculado.
 */

/** Um nível persistido, já com o título do quiz vinculado (para exibição). */
export interface LevelRecord {
  id: string;
  label: string;
  position: number;
  isEnabled: boolean;
  quizId: string;
  /** Título do quiz vinculado — conveniência para o admin e a tela inicial. */
  quizTitle: string;
  /** Quantas perguntas o quiz vinculado tem (0 = quiz vazio; não jogável). */
  questionCount: number;
}

export interface CreateLevelInput {
  label: string;
  quizId: string;
  /** Se omitido, o nível entra no fim da lista. */
  position?: number;
  isEnabled?: boolean;
}

export interface UpdateLevelInput {
  label?: string;
  quizId?: string;
  isEnabled?: boolean;
}

export interface LevelRepository {
  /** Lista todos os níveis, ordenados por posição. */
  listLevels(): Promise<LevelRecord[]>;

  /** Lista apenas os níveis habilitados e com quiz jogável (>=1 pergunta). */
  listPlayableLevels(): Promise<LevelRecord[]>;

  findLevel(levelId: string): Promise<LevelRecord | null>;

  /**
   * Cria um nível. Se position não for informada, usa (maior posição atual + 1).
   * Lança se o quizId já estiver vinculado a outro nível (regra "um quiz = um
   * nível", garantida também pelo unique no banco).
   */
  createLevel(input: CreateLevelInput): Promise<LevelRecord>;

  updateLevel(levelId: string, input: UpdateLevelInput): Promise<LevelRecord>;

  deleteLevel(levelId: string): Promise<void>;

  /**
   * Reordena TODOS os níveis conforme a lista de ids fornecida (a ordem do array
   * vira as posições 0,1,2...). Deve ser ATÔMICO e resolver o conflito do índice
   * único de posição (não dá para fazer swaps diretos). A implementação real usa
   * uma fase intermediária (posições negativas temporárias) dentro de uma
   * transação.
   */
  reorderLevels(orderedIds: string[]): Promise<LevelRecord[]>;
}