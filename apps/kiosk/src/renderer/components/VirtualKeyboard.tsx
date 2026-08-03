import { useState } from "react";

interface VirtualKeyboardProps {
  /** Valor atual do campo sendo editado. */
  value: string;
  /** Chamado a cada mudança (tecla pressionada, backspace, etc.). */
  onChange: (next: string) => void;
  /** Chamado quando o usuário confirma (tecla OK/Enter). */
  onEnter?: () => void;
  /** Chamado ao fechar o teclado. */
  onClose?: () => void;
  /** Limite de caracteres (opcional). */
  maxLength?: number;
}

// Layout QWERTY em linhas. A última linha tem controles.
const ROWS_LOWER = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m"],
];
const ROWS_UPPER = ROWS_LOWER.map((row) => row.map((k) => k.toUpperCase()));

/**
 * Teclado virtual na tela, para uso em TV touchscreen (sem teclado físico).
 * Aparece fixo na parte de baixo. Suporta letras, números, maiúsculas, espaço,
 * apagar e confirmar. É agnóstico: opera sobre uma string via value/onChange.
 */
export function VirtualKeyboard({
  value,
  onChange,
  onEnter,
  onClose,
  maxLength,
}: VirtualKeyboardProps) {
  const [upper, setUpper] = useState(false);
  const rows = upper ? ROWS_UPPER : ROWS_LOWER;

  function press(key: string) {
    if (maxLength && value.length >= maxLength) return;
    onChange(value + key);
    // Auto-desativa maiúscula após uma letra (comportamento tipo shift).
    if (upper) setUpper(false);
  }

  function backspace() {
    onChange(value.slice(0, -1));
  }

  return (
    <div className="vk">
      <div className="vk-rows">
        {rows.map((row, i) => (
          <div className="vk-row" key={i}>
            {row.map((k) => (
              <button
                key={k}
                className="vk-key"
                onClick={() => press(k)}
                type="button"
              >
                {k}
              </button>
            ))}
          </div>
        ))}
        <div className="vk-row">
          <button
            className={`vk-key vk-wide ${upper ? "vk-active" : ""}`}
            onClick={() => setUpper((u) => !u)}
            type="button"
          >
            ⇧
          </button>
          <button
            className="vk-key vk-space"
            onClick={() => press(" ")}
            type="button"
          >
            espaço
          </button>
          <button
            className="vk-key vk-wide"
            onClick={backspace}
            type="button"
          >
            ⌫
          </button>
          <button
            className="vk-key vk-wide vk-ok"
            onClick={() => (onEnter ? onEnter() : onClose?.())}
            type="button"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}