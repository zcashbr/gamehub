/**
 * Traduz erros técnicos em mensagens amigáveis para o operador do admin.
 *
 * Estratégia:
 *  - Erros de domínio (VALIDATION_ERROR, NOT_FOUND, etc.) já vêm com uma
 *    mensagem em português pensada para o usuário — então usamos a própria
 *    mensagem do servidor como texto principal, e o código só define um TÍTULO
 *    e um tom (categoria).
 *  - Para o código genérico INTERNAL (erro inesperado), a mensagem do servidor
 *    é vaga ("Erro interno inesperado"); então damos uma mensagem amigável
 *    própria e o detalhe técnico fica no expansível.
 *
 * O objeto de erro do IpcResult é { code, message }.
 */

export interface FriendlyError {
  /** Título curto do modal (ex.: "Dado inválido"). */
  title: string;
  /** Mensagem amigável exibida em destaque. */
  message: string;
}

interface IpcErrorLike {
  code: string;
  message: string;
}

/** Títulos por código. A mensagem principal vem do servidor (quando útil). */
const TITLES: Record<string, string> = {
  VALIDATION_ERROR: "Dado inválido",
  NOT_FOUND: "Não encontrado",
  CONFLICT: "Conflito",
  UNAUTHORIZED: "Sessão expirada",
  NO_ACTIVE_QUIZ: "Nenhum quiz ativo",
  INTERNAL: "Erro inesperado",
};

/** Mensagens que substituem a do servidor quando esta não é amigável. */
const OVERRIDE_MESSAGE: Record<string, string> = {
  INTERNAL:
    "Algo deu errado ao executar esta ação. Tente novamente; se persistir, confira os detalhes técnicos ou o arquivo de log.",
  UNAUTHORIZED:
    "Sua sessão expirou ou não está autorizada. Faça login novamente para continuar.",
};

/**
 * Converte um erro do IpcResult (ou um Error/valor qualquer) numa FriendlyError.
 */
export function toFriendlyError(error: unknown): FriendlyError {
  const ipc = normalize(error);
  const title = TITLES[ipc.code] ?? "Erro";
  const message =
    OVERRIDE_MESSAGE[ipc.code] ??
    (ipc.message && ipc.message.trim().length > 0
      ? ipc.message
      : "Ocorreu um erro. Verifique os detalhes técnicos.");
  return { title, message };
}

/** Extrai { code, message } de formatos diferentes de erro. */
function normalize(error: unknown): IpcErrorLike {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    "message" in error
  ) {
    return {
      code: String((error as { code: unknown }).code),
      message: String((error as { message: unknown }).message),
    };
  }
  if (error instanceof Error) {
    return { code: "INTERNAL", message: error.message };
  }
  return { code: "INTERNAL", message: String(error) };
}

/** Monta o texto técnico do expansível (código + mensagem crua). */
export function technicalDetail(error: unknown): string {
  const ipc = normalize(error);
  const lines = [`Código: ${ipc.code}`, `Mensagem: ${ipc.message}`];
  if (error instanceof Error && error.stack) {
    lines.push("", error.stack);
  }
  return lines.join("\n");
}