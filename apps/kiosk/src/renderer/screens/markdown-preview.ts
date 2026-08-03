/**
 * Preview leve do Markdown de perguntas, no renderer.
 *
 * Faz um parse simples SÓ para pré-visualização — o parse de verdade e a
 * validação acontecem no main (domínio) na hora de importar. Aqui priorizamos
 * mostrar algo útil e sinalizar problemas óbvios, não validar a fundo.
 */

export interface PreviewOption {
  text: string;
  isCorrect: boolean;
}
export interface PreviewQuestion {
  prompt: string;
  timeSec: number | null;
  points: number | null;
  options: PreviewOption[];
  /** Problemas detectados (ex.: nº de corretas != 1, opções fora de 2-4). */
  issues: string[];
}

export function previewMarkdown(markdown: string): PreviewQuestion[] {
  const lines = markdown.split(/\r?\n/);
  const questions: PreviewQuestion[] = [];
  let current: PreviewQuestion | null = null;

  const finish = () => {
    if (!current) return;
    // Detecta problemas para sinalizar no preview.
    const correct = current.options.filter((o) => o.isCorrect).length;
    if (current.options.length < 2 || current.options.length > 4) {
      current.issues.push("precisa de 2 a 4 opções");
    }
    if (correct !== 1) {
      current.issues.push(`tem ${correct} opções corretas (deve ser 1)`);
    }
    questions.push(current);
    current = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (line.length === 0) continue;

    const heading = /^#\s+(.+)$/.exec(line);
    if (heading) {
      finish();
      current = {
        prompt: heading[1]!.trim(),
        timeSec: null,
        points: null,
        options: [],
        issues: [],
      };
      continue;
    }

    const meta = /^@(time|score)\s*:\s*(\d+)\s*$/i.exec(line);
    if (meta && current) {
      const value = Number(meta[2]);
      if (meta[1]!.toLowerCase() === "time") current.timeSec = value;
      else current.points = value;
      continue;
    }

    const option = /^-\s*\[([ xX])\]\s+(.+)$/.exec(line);
    if (option && current) {
      current.options.push({
        text: option[2]!.trim(),
        isCorrect: option[1]!.toLowerCase() === "x",
      });
      continue;
    }
  }
  finish();
  return questions;
}