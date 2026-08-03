/**
 * GameRegistry — ponto único de registro e descoberta de jogos.
 *
 * O launcher consulta o registry para saber quais jogos existem; nunca importa
 * um jogo diretamente. Jogos se registram na inicialização do app (em
 * apps/kiosk), mantendo o núcleo desacoplado das implementações concretas.
 */

import { type GameId, type GameModule, isGameModule } from "./game-module.js";

export class DuplicateGameError extends Error {
  constructor(id: GameId) {
    super(`Já existe um jogo registrado com o id "${id}".`);
    this.name = "DuplicateGameError";
  }
}

export class InvalidGameModuleError extends Error {
  constructor(reason: string) {
    super(`Módulo de jogo inválido: ${reason}`);
    this.name = "InvalidGameModuleError";
  }
}

export class GameRegistry {
  private readonly games = new Map<GameId, GameModule>();

  /**
   * Registra um jogo. Rejeita módulos malformados e IDs duplicados, para que um
   * jogo quebrado falhe de forma explícita na inicialização, e não silenciosa
   * durante o evento.
   */
  register(module: GameModule): void {
    if (!isGameModule(module)) {
      throw new InvalidGameModuleError(
        "não satisfaz o contrato GameModule (manifest ou Screen ausente/ inválido).",
      );
    }
    const { id } = module.manifest;
    if (this.games.has(id)) {
      throw new DuplicateGameError(id);
    }
    this.games.set(id, module);
  }

  /** Retorna um jogo pelo id, ou undefined se não registrado. */
  get(id: GameId): GameModule | undefined {
    return this.games.get(id);
  }

  /** Indica se um jogo está registrado. */
  has(id: GameId): boolean {
    return this.games.has(id);
  }

  /**
   * Lista os jogos habilitados, ordenados para exibição no launcher
   * (por `order`, desempatando pelo título). Jogos desabilitados pelo admin
   * são omitidos.
   */
  listForLauncher(): readonly GameModule[] {
    return [...this.games.values()]
      .filter((g) => g.manifest.enabled)
      .sort(
        (a, b) =>
          a.manifest.order - b.manifest.order ||
          a.manifest.title.localeCompare(b.manifest.title),
      );
  }

  /** Lista todos os jogos registrados, habilitados ou não (uso do admin). */
  listAll(): readonly GameModule[] {
    return [...this.games.values()];
  }

  /** Número de jogos registrados. */
  get size(): number {
    return this.games.size;
  }
}
