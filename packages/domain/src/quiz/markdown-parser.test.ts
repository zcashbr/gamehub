import { describe, it, expect } from "vitest";
import { parseQuestionsMarkdown } from "./markdown-parser.js";
import { validateQuestion } from "./validation.js";
import { ValidationError } from "../errors.js";

describe("parseQuestionsMarkdown", () => {
  it("faz o parse de uma pergunta simples", () => {
    const md = `# Capital do Brasil?
- [x] Brasília
- [ ] Rio`;
    const { questions } = parseQuestionsMarkdown(md);
    expect(questions).toHaveLength(1);
    expect(questions[0]!.prompt).toBe("Capital do Brasil?");
    expect(questions[0]!.options).toEqual([
      { text: "Brasília", isCorrect: true },
      { text: "Rio", isCorrect: false },
    ]);
    expect(questions[0]!.timeSec).toBeNull();
    expect(questions[0]!.points).toBeNull();
  });

  it("faz o parse de @time e @score", () => {
    const md = `# Quanto é 2+2?
@time: 15
@score: 200
- [x] 4
- [ ] 5`;
    const { questions } = parseQuestionsMarkdown(md);
    expect(questions[0]!.timeSec).toBe(15);
    expect(questions[0]!.points).toBe(200);
  });

  it("faz o parse de várias perguntas", () => {
    const md = `# P1?
- [x] A
- [ ] B

# P2?
- [ ] C
- [x] D`;
    const { questions } = parseQuestionsMarkdown(md);
    expect(questions).toHaveLength(2);
    expect(questions[1]!.prompt).toBe("P2?");
    expect(questions[1]!.options[1]!.isCorrect).toBe(true);
  });

  it("aceita [X] maiúsculo como correta", () => {
    const md = `# P?
- [X] Certa
- [ ] Errada`;
    const { questions } = parseQuestionsMarkdown(md);
    expect(questions[0]!.options[0]!.isCorrect).toBe(true);
  });

  it("gera aviso para linha não reconhecida", () => {
    const md = `# P?
isso é lixo
- [x] A
- [ ] B`;
    const { warnings } = parseQuestionsMarkdown(md);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0]).toContain("ignorada");
  });

  it("rejeita conteúdo vazio", () => {
    expect(() => parseQuestionsMarkdown("   ")).toThrow(ValidationError);
  });

  it("rejeita quando não há nenhuma pergunta", () => {
    expect(() => parseQuestionsMarkdown("só texto solto")).toThrow(
      /Nenhuma pergunta/,
    );
  });

  it("rejeita opção antes de uma pergunta", () => {
    expect(() => parseQuestionsMarkdown("- [x] solta")).toThrow(
      /antes de qualquer pergunta/,
    );
  });

  it("o resultado do parser passa pela validação de domínio", () => {
    const md = `# Pergunta válida?
- [x] Certa
- [ ] Errada`;
    const { questions } = parseQuestionsMarkdown(md);
    // Não deve lançar: 2 opções, 1 correta.
    expect(() => validateQuestion(questions[0]!)).not.toThrow();
  });

  it("parser aceita, mas validação REJEITA pergunta com 2 corretas", () => {
    const md = `# Pergunta ruim?
- [x] A
- [x] B`;
    const { questions } = parseQuestionsMarkdown(md);
    // O parser estrutura, mas a regra de negócio é pega na validação.
    expect(() => validateQuestion(questions[0]!)).toThrow(
      /exatamente uma opção correta/,
    );
  });
});