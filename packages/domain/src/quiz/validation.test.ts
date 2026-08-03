import { describe, it, expect } from "vitest";
import { validateQuestion, validateQuiz } from "./validation.js";
import { ValidationError } from "../errors.js";

describe("validateQuestion", () => {
  const validOptions = [
    { text: "Paris", isCorrect: true },
    { text: "Londres", isCorrect: false },
  ];

  it("aceita uma pergunta válida com 2 opções", () => {
    const result = validateQuestion({
      prompt: "Capital da França?",
      options: validOptions,
    });
    expect(result.prompt).toBe("Capital da França?");
    expect(result.options).toHaveLength(2);
    expect(result.timeSec).toBeNull();
    expect(result.points).toBeNull();
  });

  it("apara espaços do enunciado e das opções", () => {
    const result = validateQuestion({
      prompt: "  Pergunta com espaços  ",
      options: [
        { text: "  A  ", isCorrect: true },
        { text: "B", isCorrect: false },
      ],
    });
    expect(result.prompt).toBe("Pergunta com espaços");
    expect(result.options[0]!.text).toBe("A");
  });

  it("rejeita menos de 2 opções", () => {
    expect(() =>
      validateQuestion({
        prompt: "P",
        options: [{ text: "só uma", isCorrect: true }],
      }),
    ).toThrow(ValidationError);
  });

  it("rejeita mais de 4 opções", () => {
    expect(() =>
      validateQuestion({
        prompt: "P",
        options: [
          { text: "1", isCorrect: true },
          { text: "2", isCorrect: false },
          { text: "3", isCorrect: false },
          { text: "4", isCorrect: false },
          { text: "5", isCorrect: false },
        ],
      }),
    ).toThrow(/entre 2 e 4 opções/);
  });

  it("rejeita quando nenhuma opção é correta", () => {
    expect(() =>
      validateQuestion({
        prompt: "P",
        options: [
          { text: "A", isCorrect: false },
          { text: "B", isCorrect: false },
        ],
      }),
    ).toThrow(/exatamente uma opção correta/);
  });

  it("rejeita quando há mais de uma opção correta", () => {
    expect(() =>
      validateQuestion({
        prompt: "P",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: true },
        ],
      }),
    ).toThrow(/exatamente uma opção correta/);
  });

  it("rejeita duração fora do intervalo", () => {
    expect(() =>
      validateQuestion({ prompt: "P", timeSec: 3, options: validOptions }),
    ).toThrow(/Duração/);
    expect(() =>
      validateQuestion({ prompt: "P", timeSec: 601, options: validOptions }),
    ).toThrow(/Duração/);
  });

  it("aceita duração e pontos válidos", () => {
    const result = validateQuestion({
      prompt: "P",
      timeSec: 30,
      points: 250,
      options: validOptions,
    });
    expect(result.timeSec).toBe(30);
    expect(result.points).toBe(250);
  });

  it("rejeita enunciado vazio", () => {
    expect(() =>
      validateQuestion({ prompt: "   ", options: validOptions }),
    ).toThrow(/Enunciado/);
  });
});

describe("validateQuiz", () => {
  it("aceita um quiz mínimo e aplica defaults", () => {
    const result = validateQuiz({ title: "Quiz do Evento" });
    expect(result.title).toBe("Quiz do Evento");
    expect(result.language).toBe("pt-BR");
    expect(result.defaultTimeSec).toBe(20);
    expect(result.defaultPoints).toBe(100);
    expect(result.questions).toEqual([]);
  });

  it("valida perguntas aninhadas", () => {
    const result = validateQuiz({
      title: "Quiz",
      questions: [
        {
          prompt: "1+1?",
          options: [
            { text: "2", isCorrect: true },
            { text: "3", isCorrect: false },
          ],
        },
      ],
    });
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]!.prompt).toBe("1+1?");
  });

  it("rejeita idioma não suportado", () => {
    expect(() => validateQuiz({ title: "Q", language: "fr" })).toThrow(
      /idioma/,
    );
  });

  it("rejeita título vazio", () => {
    expect(() => validateQuiz({ title: "" })).toThrow(/Título/);
  });

  it("propaga erro de pergunta inválida", () => {
    expect(() =>
      validateQuiz({
        title: "Q",
        questions: [{ prompt: "P", options: [{ text: "só", isCorrect: true }] }],
      }),
    ).toThrow(ValidationError);
  });
});