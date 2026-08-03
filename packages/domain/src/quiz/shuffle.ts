/**
 * Embaralhamento Fisher-Yates.
 *
 * Portado do ZecQuiz (método shuffle). Usa randomInt do node:crypto para
 * aleatoriedade de qualidade (melhor que Math.random). Retorna um NOVO array
 * (não muta o original), para manter a função previsível.
 *
 * O gerador de aleatoriedade é injetável para permitir testes determinísticos.
 */

/** Gera um inteiro em [0, max). Assinatura compatível com crypto.randomInt. */
export type RandomInt = (max: number) => number;

/** randomInt padrão baseado em Web Crypto, com fallback para Math.random. */
export const defaultRandomInt: RandomInt = (max: number): number => {
  const cryptoObj = (globalThis as {
    crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array };
  }).crypto;
  if (cryptoObj?.getRandomValues) {
    const array = new Uint32Array(1);
    cryptoObj.getRandomValues(array);
    return array[0]! % max;
  }
  return Math.floor(Math.random() * max);
};

/**
 * Retorna uma cópia embaralhada de `values`. Não muta a entrada.
 *
 * @param values Array a embaralhar.
 * @param randomInt Gerador de aleatoriedade (injetável para testes).
 */
export function shuffle<T>(
  values: readonly T[],
  randomInt: RandomInt = defaultRandomInt,
): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const replacement = randomInt(index + 1);
    [result[index], result[replacement]] = [
      result[replacement]!,
      result[index]!,
    ];
  }
  return result;
}