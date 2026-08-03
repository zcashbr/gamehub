/**
 * Validação de quiz e perguntas.
 *
 * Portado do ZecQuiz (src/domain/trivia/validation.ts), adaptado ao GameHub:
 *   - Removida a noção de "prize" em ZEC (o app não paga prêmio no código).
 *   - Idioma default pt-BR.
 *   - Mantida a regra central: cada pergunta tem 2 a 4 opções e exatamente
 *     uma correta.
 *
 * Esta é lógica pura: não conhece Prisma nem banco. Serviços chamam estas
 * funções ANTES de persistir, garantindo que nenhum dado inválido chegue ao
 * banco — inclusive no import por Markdown.
 */

import { ValidationError } from "../errors.js";

export interface QuestionOptionInput {
  text: string;
  isCorrect: boolean;
}

export interface QuestionInput {
  prompt: string;
  /** Duração da pergunta em segundos. Null = usa o default do quiz. */
  timeSec?: number | null;
  /** Pontos por acerto. Null/ausente = usa o default do quiz. */
  points?: number | null;
  options: QuestionOptionInput[];
}

export interface QuizInput {
  title: string;
  language?: string;
  defaultTimeSec?: number;
  defaultPoints?: number;
  questions?: QuestionInput[];
}

/** Idiomas suportados. */
const SUPPORTED_LANGUAGES = ["pt-BR", "en"] as const;
type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

function language(value: unknown): SupportedLanguage {
  if (typeof value === "string") {
    const normalized = value.trim();
    if ((SUPPORTED_LANGUAGES as readonly string[]).includes(normalized)) {
      return normalized as SupportedLanguage;
    }
  }
  throw new ValidationError("O idioma do quiz deve ser pt-BR ou en");
}

/** Texto obrigatório, aparado, com limite máximo de tamanho. */
function requiredText(value: unknown, field: string, maximum: number): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError(`${field} é obrigatório`);
  }
  const result = value.trim();
  if (result.length > maximum) {
    throw new ValidationError(`${field} não pode exceder ${maximum} caracteres`);
  }
  return result;
}

/** Inteiro dentro de um intervalo fechado [minimum, maximum]. */
function boundedInteger(
  value: unknown,
  field: string,
  minimum: number,
  maximum: number,
): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new ValidationError(
      `${field} deve ser um inteiro entre ${minimum} e ${maximum}`,
    );
  }
  return value;
}

export interface ValidatedQuestion {
  prompt: string;
  timeSec: number | null;
  points: number | null;
  options: QuestionOptionInput[];
}

/**
 * Valida uma pergunta. Regra central herdada do ZecQuiz: entre 2 e 4 opções,
 * com exatamente uma correta. Textos das opções até 500 chars; enunciado até
 * 4000. Duração (se informada) entre 5 e 600s; pontos (se informados) entre
 * 1 e 10000.
 */
export function validateQuestion(input: QuestionInput): ValidatedQuestion {
  if (!input || typeof input !== "object") {
    throw new ValidationError("A pergunta deve ser um objeto");
  }
  if (
    !Array.isArray(input.options) ||
    input.options.length < 2 ||
    input.options.length > 4
  ) {
    throw new ValidationError("Cada pergunta deve ter entre 2 e 4 opções");
  }

  const options = input.options.map((option, index) => ({
    text: requiredText(option?.text, `opções[${index}].texto`, 500),
    isCorrect: option?.isCorrect === true,
  }));

  const correctCount = options.filter((o) => o.isCorrect).length;
  if (correctCount !== 1) {
    throw new ValidationError(
      "Cada pergunta deve ter exatamente uma opção correta",
    );
  }

  return {
    prompt: requiredText(input.prompt, "Enunciado da pergunta", 4000),
    timeSec:
      input.timeSec == null
        ? null
        : boundedInteger(input.timeSec, "Duração da pergunta", 5, 600),
    points:
      input.points == null
        ? null
        : boundedInteger(input.points, "Pontos da pergunta", 1, 10000),
    options,
  };
}

export interface ValidatedQuiz {
  title: string;
  language: SupportedLanguage;
  defaultTimeSec: number;
  defaultPoints: number;
  questions: ValidatedQuestion[];
}

/**
 * Valida um quiz completo (definição + perguntas). Um quiz pode ser criado sem
 * perguntas (adicionadas depois), mas se vierem, cada uma é validada.
 */
export function validateQuiz(input: QuizInput): ValidatedQuiz {
  if (!input || typeof input !== "object") {
    throw new ValidationError("O quiz deve ser um objeto");
  }

  return {
    title: requiredText(input.title, "Título do quiz", 120),
    language: language(input.language ?? "pt-BR"),
    defaultTimeSec: boundedInteger(
      input.defaultTimeSec ?? 20,
      "Duração padrão da pergunta",
      5,
      600,
    ),
    defaultPoints: boundedInteger(
      input.defaultPoints ?? 100,
      "Pontos padrão da pergunta",
      1,
      10000,
    ),
    questions: (input.questions ?? []).map(validateQuestion),
  };
}