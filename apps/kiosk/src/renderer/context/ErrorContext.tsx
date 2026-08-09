import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ErrorModal } from "../components/ErrorModal";

/**
 * Contexto de erro do admin.
 *
 * Qualquer painel chama `showError(error)` para abrir um modal padronizado com
 * mensagem amigável + detalhes técnicos expansíveis. Centraliza a exibição de
 * falhas: em vez de cada painel ter seu texto vermelho, todos disparam o mesmo
 * modal.
 *
 * Uso:
 *   const { showError } = useError();
 *   const res = await api.adminScreensaver.addVideo(token);
 *   if (!res.ok) return showError(res.error);
 */

interface ErrorContextValue {
  /** Abre o modal de erro a partir de um erro do IpcResult, Error ou string. */
  showError: (error: unknown) => void;
  /** Fecha o modal (normalmente não precisa chamar manualmente). */
  clearError: () => void;
}

const ErrorContext = createContext<ErrorContextValue | null>(null);

export function ErrorProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<unknown | null>(null);

  const showError = useCallback((error: unknown) => {
    setCurrent(error);
  }, []);

  const clearError = useCallback(() => {
    setCurrent(null);
  }, []);

  const value = useMemo(
    () => ({ showError, clearError }),
    [showError, clearError],
  );

  return (
    <ErrorContext.Provider value={value}>
      {children}
      {current !== null && (
        <ErrorModal error={current} onClose={clearError} />
      )}
    </ErrorContext.Provider>
  );
}

/**
 * Hook para disparar o modal de erro. Se usado fora do ErrorProvider, cai num
 * fallback seguro (loga no console) em vez de quebrar — assim um painel isolado
 * não estoura se esquecerem do provider.
 */
export function useError(): ErrorContextValue {
  const ctx = useContext(ErrorContext);
  if (!ctx) {
    return {
      showError: (error) => console.error("[erro sem provider]:", error),
      clearError: () => {},
    };
  }
  return ctx;
}