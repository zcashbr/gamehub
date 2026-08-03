interface ZcashLogoProps {
  /** Tamanho em CSS (ex.: "1em", "48px"). Padrão: 1em (acompanha o texto). */
  size?: string;
  className?: string;
}

/**
 * Logo do GameHub: um controle de videogame estilizado nas cores da Zcash
 * (corpo preto com contorno dourado, botões dourados) e o "Z" da Zcash recortado
 * no d-pad. Desenhado em SVG inline — não depende de arquivo externo, o que
 * simplifica o empacotamento .exe.
 */
export function ZcashLogo({ size = "1em", className = "" }: ZcashLogoProps) {
  return (
    <span
      className={`zc-logo ${className}`}
      style={{ width: size, height: size }}
      aria-label="GameHub Zcash"
      role="img"
    >
      <svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
        {/* Corpo do controle */}
        <path
          d="M40 46 C30 46 25 52 22 60 L11 84 C7 92 12 101 21 99 L36 92
             C39 90.5 42 90 45 90 H75 C78 90 81 90.5 84 92 L99 99
             C108 101 113 92 109 84 L98 60 C95 52 90 46 80 46 Z"
          fill="#171717"
          stroke="#f4b728"
          strokeWidth="3"
        />
        {/* D-pad dourado */}
        <rect x="28" y="63" width="24" height="9" rx="2" fill="#f4b728" />
        <rect x="35.5" y="55.5" width="9" height="24" rx="2" fill="#f4b728" />
        {/* Z da Zcash recortado no centro do d-pad */}
        <path
          d="M34 64.5 H46 V67.5 L39.5 74.5 H46 V77 H34 V74 L40.5 67 H34 Z"
          fill="#171717"
        />
        {/* Botões de ação dourados */}
        <circle cx="83" cy="60" r="5" fill="#f4b728" />
        <circle cx="94" cy="71" r="5" fill="#f4b728" />
        <circle cx="72" cy="71" r="5" fill="#f4b728" />
        <circle cx="83" cy="82" r="5" fill="#f4b728" />
      </svg>
    </span>
  );
}