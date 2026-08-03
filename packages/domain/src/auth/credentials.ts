/**
 * Validação de credenciais de administrador.
 *
 * Portado do ZecQuiz (normalizeUsername/validatePassword), adaptado ao GameHub.
 * Lógica pura: não faz hash nem toca banco — só valida formato. O hash Argon2id
 * fica no AuthService (camada de serviços), pois depende de biblioteca nativa.
 */

import { ValidationError } from "../errors.js";

/** Regras de tamanho da senha do admin. */
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 256;

/**
 * Normaliza e valida um username: minúsculas, 3–64 caracteres, começando por
 * letra/dígito, permitindo ponto, sublinhado e hífen. Retorna a forma
 * normalizada (aparada e em minúsculas).
 */
export function normalizeUsername(username: unknown): string {
  if (typeof username !== "string") {
    throw new ValidationError("O nome de usuário é obrigatório");
  }
  const normalized = username.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(normalized)) {
    throw new ValidationError(
      "O nome de usuário deve ter de 3 a 64 caracteres: letras minúsculas, números, ponto, sublinhado ou hífen",
    );
  }
  return normalized;
}

/**
 * Valida a força mínima da senha. Mantém simples (tamanho), como o ZecQuiz,
 * mas com mínimo de 8 (o ZecQuiz usava 6) por ser a senha do portal admin.
 */
export function validatePassword(password: unknown): string {
  if (typeof password !== "string") {
    throw new ValidationError("A senha é obrigatória");
  }
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new ValidationError(
      `A senha deve ter entre ${PASSWORD_MIN} e ${PASSWORD_MAX} caracteres`,
    );
  }
  return password;
}