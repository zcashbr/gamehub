import { useEffect, useRef, useState } from "react";

interface ScreensaverProps {
  videos: ScreensaverVideoDto[];
  mode: ScreensaverModeDto;
  muted: boolean;
  /** Chamado ao detectar o toque duplo (sai do screensaver). */
  onExit: () => void;
}

/** Janela (ms) para considerar dois toques como "toque duplo". */
const DOUBLE_TAP_MS = 400;

/**
 * Protetor de tela em vídeo (modo stand-by).
 *
 * - Ocupa a tela inteira, fundo preto. O vídeo é exibido em uma moldura 9×16
 *   (retrato) centralizada, com object-fit: cover — preenche a moldura sem
 *   distorcer, cortando o excesso.
 * - Reproduz a lista de vídeos em loop. Sequencial (na ordem) ou aleatório,
 *   conforme `mode`. Ao terminar um vídeo, avança para o próximo.
 * - SAÍDA: toque duplo (dois toques em até 400ms). Um toque simples NÃO sai —
 *   evita saída acidental por um encostão na TV durante o evento.
 *
 * Observação: o vídeo pode vir MUDO (muted) por configuração. Navegadores só
 * permitem autoplay sem interação quando o vídeo está mudo; com som, alguns
 * ambientes podem bloquear o autoplay — por isso o mudo é o default seguro.
 */
export function Screensaver({ videos, mode, muted, onExit }: ScreensaverProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastTapRef = useRef<number>(0);

  // Índice do vídeo atual. Em modo aleatório, sorteamos o próximo a cada troca.
  const [index, setIndex] = useState(() =>
    mode === "random" && videos.length > 0
      ? Math.floor(Math.random() * videos.length)
      : 0,
  );

  const current = videos[index];

  // Avança para o próximo vídeo (sequencial: +1 circular; aleatório: sorteia
  // diferente do atual quando houver mais de um).
  function next() {
    if (videos.length <= 1) return; // um só vídeo: o loop do <video> cuida
    if (mode === "random") {
      let n = index;
      while (n === index) n = Math.floor(Math.random() * videos.length);
      setIndex(n);
    } else {
      setIndex((i) => (i + 1) % videos.length);
    }
  }

  // Toca o vídeo ao trocar de índice.
  useEffect(() => {
    const el = videoRef.current;
    if (el) {
      el.currentTime = 0;
      void el.play().catch(() => {
        // Se o autoplay for bloqueado (ex.: com som), tenta mudo como fallback.
        el.muted = true;
        void el.play().catch(() => {});
      });
    }
  }, [index]);

  // Detector de toque duplo em qualquer ponto da tela.
  function handleTap() {
    const now = Date.now();
    if (now - lastTapRef.current <= DOUBLE_TAP_MS) {
      lastTapRef.current = 0;
      onExit();
    } else {
      lastTapRef.current = now;
    }
  }

  if (!current) {
    // Sem vídeo válido — não deveria acontecer (o App só entra com vídeos), mas
    // por segurança: um toque duplo ainda sai.
    return (
      <div
        className="screensaver"
        onPointerDown={handleTap}
        role="presentation"
      />
    );
  }

  return (
    <div className="screensaver" onPointerDown={handleTap} role="presentation">
      <div className="screensaver-frame">
        <video
          ref={videoRef}
          className="screensaver-video"
          src={current.url}
          // Um só vídeo: loop nativo. Vários: troca no onEnded.
          loop={videos.length <= 1}
          muted={muted}
          autoPlay
          playsInline
          // Sem controles: é um protetor de tela, não um player.
          controls={false}
          onEnded={next}
        />
      </div>
      <div className="screensaver-hint">Toque duas vezes para começar</div>
    </div>
  );
}