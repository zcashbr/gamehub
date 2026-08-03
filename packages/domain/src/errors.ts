/**
 * Erros de domínio do GameHub.
 *
 * Portado e simplificado do ZecQuiz. Diferente do original, NÃO carregam
 * statusCode HTTP — este é um app local, não uma API. Cada erro tem um `code`
 * estável que a UI pode usar para decidir como reagir (ex.: mostrar mensagem
 * de validação vs. erro inesperado).
 */

export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

/** Entrada inválida — o dado fornecido não satisfaz as regras do domínio. */
export class ValidationError extends DomainError {
  constructor(message: string, details?: unknown) {
    super("VALIDATION_ERROR", message, details);
    this.name = "ValidationError";
  }
}

/** Recurso não encontrado (ex.: quiz inexistente). */
export class NotFoundError extends DomainError {
  constructor(resource: string) {
    super("NOT_FOUND", `${resource} não encontrado`);
    this.name = "NotFoundError";
  }
}

/** Conflito de estado (ex.: responder uma pergunta já respondida). */
export class ConflictError extends DomainError {
  constructor(message: string) {
    super("CONFLICT", message);
    this.name = "ConflictError";
  }
}

/** Falha de autenticação (credenciais inválidas ou sessão ausente/expirada). */
export class UnauthorizedError extends DomainError {
  constructor(message = "Não autorizado") {
    super("UNAUTHORIZED", message);
    this.name = "UnauthorizedError";
  }
}