/**
 * Parser do formato Markdown de perguntas do GameHub.
 *
 * Sintaxe:
 *
 *   # Enunciado da pergunta
 *   @time: 15     (opcional — sobrescreve a duração padrão, em segundos)
 *   @score: 200   (opcional — sobrescreve os pontos padrão)
 *   - [x] Opção correta
 *   - [ ] Opção errada
 *   - [ ] Outra errada
 *
 * Regras:
 *   - Cada pergunta começa com "# ".
 *   - Opções são itens de lista "- [ ]" (errada) ou "- [x]" (correta).
 *   - Exatamente uma opção correta; de 2 a 4 opções (validado pelo domínio).
 *   - @time e @score são opcionais e vêm entre o enunciado e as opções.
 *   - Linhas em branco separam blocos e são ignoradas.
 *
 * O parser NÃO valida as regras de negócio (2-4 opções, 1 correta) — ele só
 * estrutura o texto. A validação fica no validateQuestion do domínio, chamada
 * pelo serviço. Assim erros de sintaxe e erros de regra ficam separados.
 */

import { ValidationError } from "../errors.js";
import type { QuestionInput } from "./validation.js";

export interface ParseResult {
  questions: QuestionInput[];
  /** Avisos não-fatais (ex.: linha ignorada). Úteis no preview. */
  warnings: string[];
}

const HEADING = /^#\s+(.+)$/;
const OPTION = /^-\s*\[([ xX])\]\s+(.+)$/;
const META = /^@(time|score)\s*:\s*(\d+)\s*$/i;

/**
 * Faz o parse do texto Markdown em perguntas estruturadas. Lança ValidationError
 * com mensagem clara (incluindo o número da linha) em erros de sintaxe.
 */
export function parseQuestionsMarkdown(markdown: string): ParseResult {
  if (typeof markdown !== "string" || markdown.trim().length === 0) {
    throw new ValidationError("O conteúdo Markdown está vazio");
  }

  const lines = markdown.split(/\r?\n/);
  const questions: QuestionInput[] = [];
  const warnings: string[] = [];

  let current: {
    prompt: string;
    time: number | null;
    score: number | null;
    options: { text: string; isCorrect: boolean }[];
    startLine: number;
  } | null = null;

  function commit() {
    if (!current) return;
    if (current.options.length === 0) {
      throw new ValidationError(
        `A pergunta iniciada na linha ${current.startLine} não tem opções`,
      );
    }
    questions.push({
      prompt: current.prompt,
      timeSec: current.time,
      points: current.score,
      options: current.options,
    });
    current = null;
  }

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i]!;
    const line = raw.trim();
    const lineNo = i + 1;

    if (line.length === 0) continue; // linha em branco: separador

    const heading = HEADING.exec(line);
    if (heading) {
      // Novo enunciado: fecha a pergunta anterior e começa outra.
      commit();
      current = {
        prompt: heading[1]!.trim(),
        time: null,
        score: null,
        options: [],
        startLine: lineNo,
      };
      continue;
    }

    const meta = META.exec(line);
    if (meta) {
      if (!current) {
        throw new ValidationError(
          `Linha ${lineNo}: "@${meta[1]}" apareceu antes de qualquer pergunta`,
        );
      }
      const key = meta[1]!.toLowerCase();
      const value = Number(meta[2]);
      if (key === "time") current.time = value;
      else current.score = value;
      continue;
    }

    const option = OPTION.exec(line);
    if (option) {
      if (!current) {
        throw new ValidationError(
          `Linha ${lineNo}: opção apareceu antes de qualquer pergunta`,
        );
      }
      const isCorrect = option[1]!.toLowerCase() === "x";
      current.options.push({ text: option[2]!.trim(), isCorrect });
      continue;
    }

    // Linha que não casa com nada conhecido: aviso não-fatal.
    warnings.push(`Linha ${lineNo} ignorada: "${line.slice(0, 40)}"`);
  }

  // Fecha a última pergunta.
  commit();

  if (questions.length === 0) {
    throw new ValidationError(
      "Nenhuma pergunta encontrada. Cada pergunta deve começar com '# '.",
    );
  }

  return { questions, warnings };
}