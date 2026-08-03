import { describe, it, expect } from "vitest";
import { GameRegistry, DuplicateGameError, InvalidGameModuleError } from "./game-registry.js";
import type { GameModule } from "./game-module.js";

// Screen fake: o registry só exige que seja uma função; não renderizamos nada aqui.
const noopScreen = (() => null) as unknown as GameModule["Screen"];

function makeGame(overrides: Partial<GameModule["manifest"]> = {}): GameModule {
  return {
    manifest: {
      id: "quiz",
      title: "Quiz",
      description: "Jogo de perguntas e respostas",
      order: 0,
      enabled: true,
      ...overrides,
    },
    Screen: noopScreen,
  };
}

describe("GameRegistry", () => {
  it("registra e recupera um jogo pelo id", () => {
    const registry = new GameRegistry();
    registry.register(makeGame());
    expect(registry.has("quiz")).toBe(true);
    expect(registry.get("quiz")?.manifest.title).toBe("Quiz");
    expect(registry.size).toBe(1);
  });

  it("rejeita id duplicado", () => {
    const registry = new GameRegistry();
    registry.register(makeGame());
    expect(() => registry.register(makeGame())).toThrow(DuplicateGameError);
  });

  it("rejeita módulo malformado", () => {
    const registry = new GameRegistry();
    const broken = { manifest: { id: "x" } } as unknown as GameModule;
    expect(() => registry.register(broken)).toThrow(InvalidGameModuleError);
  });

  it("lista apenas jogos habilitados no launcher, ordenados por order e título", () => {
    const registry = new GameRegistry();
    registry.register(makeGame({ id: "b-game", title: "Bravo", order: 1 }));
    registry.register(makeGame({ id: "a-game", title: "Alpha", order: 1 }));
    registry.register(makeGame({ id: "first", title: "Zulu", order: 0 }));
    registry.register(makeGame({ id: "hidden", title: "Oculto", order: 2, enabled: false }));

    const ids = registry.listForLauncher().map((g) => g.manifest.id);
    // order 0 primeiro; empate em order 1 desempata por título (Alpha < Bravo);
    // o desabilitado não aparece.
    expect(ids).toEqual(["first", "a-game", "b-game"]);
  });

  it("listAll inclui jogos desabilitados", () => {
    const registry = new GameRegistry();
    registry.register(makeGame({ id: "on", enabled: true }));
    registry.register(makeGame({ id: "off", enabled: false }));
    expect(registry.listAll()).toHaveLength(2);
  });
});
