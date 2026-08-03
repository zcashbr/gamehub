/**
 * Scoring de uma partida (run).
 *
 * Lógica pura, sem banco. Recebe as respostas de uma partida e produz o placar
 * agregado (pontos, acertos, duração) que vira uma linha no ranking.
 *
 * Regras (herdadas e adaptadas do ZecQuiz):
 *   - Acerto concede os pontos da pergunta; erro ou tempo esgotado concede 0.
 *   - O placar é determinístico: as mesmas respostas produzem sempre o mesmo
 *     resultado (importante para idempotência e testes).
 *   - A duração total é o critério de desempate no ranking (menor é melhor).
 */

export interface AnsweredQuestion {
  /** Pontos que a pergunta vale. */
  points: number;
  /** Se a opção escolhida pelo jogador é a correta. */
  isCorrect: boolean;
  /** Tempo que o jogador levou para responder, em ms. Null se não respondeu. */
  answerMs: number | null;
}

export interface RunScoreResult {
  /** Soma dos pontos das perguntas acertadas. */
  points: number;
  /** Quantidade de perguntas respondidas corretamente. */
  correct: number;
  /** Total de perguntas da partida. */
  total: number;
  /** Duração total da partida em ms (soma dos tempos de resposta). */
  durationMs: number;
}

/**
 * Calcula o placar de uma partida a partir das respostas.
 *
 * @param answers Respostas na ordem em que foram dadas.
 * @param totalDurationMs Duração medida da partida (início ao fim). Se fornecida,
 *   é usada como durationMs; caso contrário, soma-se os answerMs individuais.
 *   Preferir a duração medida ponta-a-ponta, mais fiel ao tempo real de jogo.
 */
export function scoreRun(
  answers: readonly AnsweredQuestion[],
  totalDurationMs?: number,
): RunScoreResult {
  let points = 0;
  let correct = 0;
  let summedMs = 0;

  for (const answer of answers) {
    if (answer.isCorrect) {
      points += Math.max(0, answer.points);
      correct += 1;
    }
    if (typeof answer.answerMs === "number" && answer.answerMs > 0) {
      summedMs += answer.answerMs;
    }
  }

  return {
    points,
    correct,
    total: answers.length,
    durationMs:
      typeof totalDurationMs === "number" && totalDurationMs >= 0
        ? totalDurationMs
        : summedMs,
  };
}

/**
 * Comparador de ranking. Ordena partidas por:
 *   1. pontos (desc — mais pontos primeiro)
 *   2. duração (asc — mais rápido primeiro, como desempate)
 *   3. id (asc — desempate final estável e determinístico)
 *
 * Use com Array.prototype.sort. Mantém a mesma filosofia de desempate estável
 * do ZecQuiz, adicionando a duração como critério intermediário.
 */
export interface RankableRun {
  id: string;
  points: number;
  durationMs: number;
}

export function compareRankedRuns(a: RankableRun, b: RankableRun): number {
  if (a.points !== b.points) return b.points - a.points;
  if (a.durationMs !== b.durationMs) return a.durationMs - b.durationMs;
  return a.id.localeCompare(b.id);
}