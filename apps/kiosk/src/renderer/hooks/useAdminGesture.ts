import { useEffect, useRef } from "react";

/**
 * Detecta o gesto secreto para revelar o acesso admin, escondido do público.
 *
 * Dois caminhos (o que for mais prático no momento):
 *  - Teclado: Ctrl+Shift+A (ideal no notebook do operador).
 *  - Toque: 5 toques rápidos no canto superior esquerdo (ideal na TV touch).
 *
 * Chama onTrigger quando qualquer um dos dois acontece.
 */
export function useAdminGesture(onTrigger: () => void): void {
  const taps = useRef<number[]>([]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey && e.shiftKey && (e.key === "A" || e.key === "a")) {
        e.preventDefault();
        onTrigger();
      }
    }

    function onTouchOrClick(e: MouseEvent | TouchEvent) {
      // Coordenada do evento (mouse ou primeiro toque).
      const point =
        "touches" in e && e.touches.length > 0
          ? e.touches[0]!
          : "changedTouches" in e && e.changedTouches.length > 0
            ? e.changedTouches[0]!
            : (e as MouseEvent);
      const x = point.clientX;
      const y = point.clientY;

      // Só conta toques no canto superior esquerdo (120x120 px).
      if (x > 120 || y > 120) {
        taps.current = [];
        return;
      }

      const now = Date.now();
      // Mantém só toques dos últimos 2 segundos.
      taps.current = taps.current.filter((t) => now - t < 2000);
      taps.current.push(now);

      if (taps.current.length >= 5) {
        taps.current = [];
        onTrigger();
      }
    }

    window.addEventListener("keydown", onKey);
    window.addEventListener("touchstart", onTouchOrClick);
    window.addEventListener("mousedown", onTouchOrClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchstart", onTouchOrClick);
      window.removeEventListener("mousedown", onTouchOrClick);
    };
  }, [onTrigger]);
}