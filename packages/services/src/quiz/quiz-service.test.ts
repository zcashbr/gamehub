import { describe, it, expect, beforeEach } from "vitest";
import { QuizService } from "./quiz-service.js";
import { InMemoryQuizRepository } from "./in-memory-quiz-repository.js";
import { NotFoundError, ValidationError } from "@gamehub/domain";

function sampleQuestions() {
  return [
    {
      prompt: "Capital do Brasil?",
      options: [
        { text: "Brasília", isCorrect: true },
        { text: "Rio", isCorrect: false },
      ],
    },
    {
      prompt: "2+2?",
      points: 200,
      options: [
        { text: "4", isCorrect: true },
        { text: "5", isCorrect: false },
      ],
    },
  ];
}

describe("QuizService", () => {
  let repo: InMemoryQuizRepository;
  let service: QuizService;

  beforeEach(() => {
    repo = new InMemoryQuizRepository();
    service = new QuizService(repo);
  });

  it("cria um quiz com defaults", async () => {
    const quiz = await service.createQuiz({ title: "Quiz do Evento" });
    expect(quiz.title).toBe("Quiz do Evento");
    expect(quiz.language).toBe("pt-BR");
    expect(quiz.defaultTimeSec).toBe(20);
    expect(quiz.defaultPoints).toBe(100);
    expect(quiz.isActive).toBe(false);
  });

  it("rejeita quiz com título vazio", async () => {
    await expect(service.createQuiz({ title: "  " })).rejects.toThrow(
      ValidationError,
    );
  });

  it("getQuiz lança NotFound para id inexistente", async () => {
    await expect(service.getQuiz("nao-existe")).rejects.toThrow(NotFoundError);
  });

  it("define perguntas válidas com posições sequenciais", async () => {
    const quiz = await service.createQuiz({ title: "Q" });
    const questions = await service.setQuestions(quiz.id, sampleQuestions());
    expect(questions).toHaveLength(2);
    expect(questions[0]!.position).toBe(0);
    expect(questions[1]!.position).toBe(1);
    // A pergunta 2 sobrescreve os pontos; a 1 deixa null (usa default do quiz).
    expect(questions[0]!.points).toBeNull();
    expect(questions[1]!.points).toBe(200);
  });

  it("rejeita conjunto com pergunta inválida (sem opção correta)", async () => {
    const quiz = await service.createQuiz({ title: "Q" });
    await expect(
      service.setQuestions(quiz.id, [
        {
          prompt: "P",
          options: [
            { text: "A", isCorrect: false },
            { text: "B", isCorrect: false },
          ],
        },
      ]),
    ).rejects.toThrow(/exatamente uma opção correta/);
  });

  it("rejeita quiz sem perguntas", async () => {
    const quiz = await service.createQuiz({ title: "Q" });
    await expect(service.setQuestions(quiz.id, [])).rejects.toThrow(
      /ao menos uma pergunta/,
    );
  });

  it("ativa um quiz e desativa os demais", async () => {
    const a = await service.createQuiz({ title: "A" });
    const b = await service.createQuiz({ title: "B" });
    await service.activateQuiz(a.id);
    expect((await service.getActiveQuiz())?.id).toBe(a.id);
    await service.activateQuiz(b.id);
    const active = await service.getActiveQuiz();
    expect(active?.id).toBe(b.id);
    // Só um ativo por vez.
    const all = await service.listQuizzes();
    expect(all.filter((q) => q.isActive)).toHaveLength(1);
  });

  it("converte perguntas em PlayableQuestion aplicando defaults", async () => {
    const quiz = await service.createQuiz({
      title: "Q",
      defaultTimeSec: 30,
      defaultPoints: 150,
      // Desliga shuffle para testar o mapeamento de defaults em ordem estável.
      shuffleQuestions: false,
      shuffleOptions: false,
    });
    await service.setQuestions(quiz.id, sampleQuestions());
    const playable = await service.getPlayableQuestions(quiz.id);

    expect(playable).toHaveLength(2);
    // Pergunta 1 usa defaults do quiz (não sobrescreve).
    expect(playable[0]!.timeSec).toBe(30);
    expect(playable[0]!.points).toBe(150);
    // Pergunta 2 sobrescreve pontos.
    expect(playable[1]!.points).toBe(200);
    // sourceQuestionId preenchido (rastreio).
    expect(playable[0]!.sourceQuestionId).toBeTruthy();
    // Opções com posição e flag corretas.
    expect(playable[0]!.options[0]!.text).toBe("Brasília");
    expect(playable[0]!.options[0]!.isCorrect).toBe(true);
  });

  it("getPlayableQuestions falha se o quiz não tem perguntas", async () => {
    const quiz = await service.createQuiz({ title: "Vazio" });
    await expect(service.getPlayableQuestions(quiz.id)).rejects.toThrow(
      /não tem perguntas/,
    );
  });

  it("substituir perguntas troca o conjunto inteiro", async () => {
    const quiz = await service.createQuiz({ title: "Q" });
    await service.setQuestions(quiz.id, sampleQuestions());
    await service.setQuestions(quiz.id, [
      {
        prompt: "Nova única",
        options: [
          { text: "X", isCorrect: true },
          { text: "Y", isCorrect: false },
        ],
      },
    ]);
    const questions = await service.getQuestions(quiz.id);
    expect(questions).toHaveLength(1);
    expect(questions[0]!.prompt).toBe("Nova única");
  });

  it("importa perguntas a partir de Markdown", async () => {
    const quiz = await service.createQuiz({ title: "Q" });
    const md = `# Capital do Brasil?
- [x] Brasília
- [ ] Rio

# 2+2?
@score: 200
- [x] 4
- [ ] 5`;
    const questions = await service.importFromMarkdown(quiz.id, md);
    expect(questions).toHaveLength(2);
    expect(questions[0]!.prompt).toBe("Capital do Brasil?");
    expect(questions[1]!.points).toBe(200);
  });

  it("import Markdown rejeita pergunta inválida (sem correta)", async () => {
    const quiz = await service.createQuiz({ title: "Q" });
    const md = `# Ruim?
- [ ] A
- [ ] B`;
    await expect(service.importFromMarkdown(quiz.id, md)).rejects.toThrow(
      /exatamente uma opção correta/,
    );
  });

  it("não embaralha quando os flags estão desligados", async () => {
    const quiz = await service.createQuiz({
      title: "Q",
      shuffleQuestions: false,
      shuffleOptions: false,
    });
    await service.setQuestions(quiz.id, sampleQuestions());
    const a = await service.getPlayableQuestions(quiz.id);
    const b = await service.getPlayableQuestions(quiz.id);
    // Sem shuffle, duas chamadas dão a mesma ordem.
    expect(a.map((q) => q.prompt)).toEqual(b.map((q) => q.prompt));
    expect(a[0]!.prompt).toBe("Capital do Brasil?");
  });

  it("preserva a opção correta após embaralhar as opções", async () => {
    const quiz = await service.createQuiz({
      title: "Q",
      shuffleQuestions: false,
      shuffleOptions: true,
    });
    await service.setQuestions(quiz.id, [
      {
        prompt: "P?",
        options: [
          { text: "Certa", isCorrect: true },
          { text: "Errada 1", isCorrect: false },
          { text: "Errada 2", isCorrect: false },
          { text: "Errada 3", isCorrect: false },
        ],
      },
    ]);
    // Em várias tentativas, a opção "Certa" deve SEMPRE ser a marcada correta,
    // independentemente da posição em que caiu.
    for (let i = 0; i < 10; i += 1) {
      const [q] = await service.getPlayableQuestions(quiz.id);
      const correct = q!.options.find((o) => o.isCorrect);
      expect(correct?.text).toBe("Certa");
      // As posições devem ser 0..n sequenciais.
      const positions = q!.options.map((o) => o.position).sort();
      expect(positions).toEqual([0, 1, 2, 3]);
    }
  });

  it("sorteia apenas N perguntas quando questionsPerRun < total", async () => {
    const quiz = await service.createQuiz({
      title: "Banco grande",
      questionsPerRun: 1,
    });
    await service.setQuestions(quiz.id, sampleQuestions()); // 2 perguntas
    const playable = await service.getPlayableQuestions(quiz.id);
    expect(playable).toHaveLength(1); // sorteou 1 de 2
  });

  it("usa todas as perguntas quando questionsPerRun = 0", async () => {
    const quiz = await service.createQuiz({
      title: "Todas",
      questionsPerRun: 0,
    });
    await service.setQuestions(quiz.id, sampleQuestions());
    const playable = await service.getPlayableQuestions(quiz.id);
    expect(playable).toHaveLength(2);
  });

  it("usa todas quando questionsPerRun >= total", async () => {
    const quiz = await service.createQuiz({
      title: "Limite alto",
      questionsPerRun: 99,
    });
    await service.setQuestions(quiz.id, sampleQuestions());
    const playable = await service.getPlayableQuestions(quiz.id);
    expect(playable).toHaveLength(2);
  });

  it("updateQuizSettings altera questionsPerRun (nunca negativo)", async () => {
    const quiz = await service.createQuiz({ title: "Q" });
    const updated = await service.updateQuizSettings(quiz.id, {
      questionsPerRun: -5,
    });
    expect(updated.questionsPerRun).toBe(0); // clamp em 0
    const again = await service.updateQuizSettings(quiz.id, {
      questionsPerRun: 30,
    });
    expect(again.questionsPerRun).toBe(30);
  });
});