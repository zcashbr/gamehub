import { describe, it, expect } from "vitest";
import { shuffle } from "./shuffle.js";

describe("shuffle", () => {
  it("não muta o array original", () => {
    const original = [1, 2, 3, 4, 5];
    const copy = [...original];
    shuffle(original);
    expect(original).toEqual(copy);
  });

  it("mantém todos os elementos (é uma permutação)", () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const result = shuffle(input);
    expect(result).toHaveLength(input.length);
    expect([...result].sort((a, b) => a - b)).toEqual(input);
  });

  it("é determinístico com um randomInt fixo", () => {
    // randomInt que sempre retorna 0: Fisher-Yates com replacement=0 sempre.
    const always0 = () => 0;
    const a = shuffle([1, 2, 3, 4], always0);
    const b = shuffle([1, 2, 3, 4], always0);
    expect(a).toEqual(b);
  });

  it("com randomInt=0 produz a rotação conhecida", () => {
    // Fisher-Yates trocando sempre com índice 0:
    // [1,2,3] -> troca idx2<->0 -> [3,2,1] -> troca idx1<->0 -> [2,3,1]
    const result = shuffle([1, 2, 3], () => 0);
    expect(result).toEqual([2, 3, 1]);
  });

  it("array vazio ou de 1 elemento não quebra", () => {
    expect(shuffle([])).toEqual([]);
    expect(shuffle([42])).toEqual([42]);
  });
});