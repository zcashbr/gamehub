import { useEffect, useState } from "react";
import { toFriendlyError, technicalDetail } from "../friendly-error";

/**
 * Modal de erro reutilizável do admin.
 *
 * Mostra uma mensagem amigável em destaque e um "Ver detalhes técnicos"
 * expansível com código, mensagem crua e stack. Fecha clicando no X ou fora
 * (no overlay). O corpo do modal não propaga o clique, para não fechar ao
 * clicar dentro.
 */
export function ErrorModal({
  error,
  onClose,
}: {
  error: unknown;
  onClose: () => void;
}) {
  const [showTech, setShowTech] = useState(false);
  const friendly = toFriendlyError(error);
  const detail = technicalDetail(error);

  // Reseta o expansível sempre que trocar de erro.
  useEffect(() => {
    setShowTech(false);
  }, [error]);

  return (
    <div
      className="error-overlay"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="error-modal"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-label={friendly.title}
      >
        <button
          className="error-modal-close"
          onClick={onClose}
          aria-label="Fechar"
        >
          ✕
        </button>

        <div className="error-modal-icon" aria-hidden="true">
          ⚠️
        </div>
        <h2 className="error-modal-title">{friendly.title}</h2>
        <p className="error-modal-message">{friendly.message}</p>

        <button
          className="error-modal-tech-toggle"
          onClick={() => setShowTech((s) => !s)}
          aria-expanded={showTech}
        >
          {showTech ? "▲ Ocultar detalhes técnicos" : "▼ Ver detalhes técnicos"}
        </button>

        {showTech && (
          <pre className="error-modal-tech">{detail}</pre>
        )}

        <button className="button error-modal-ok" onClick={onClose}>
          Entendi
        </button>
      </div>
    </div>
  );
}