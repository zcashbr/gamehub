import { useEffect, useRef, useState } from "react";
import { VirtualKeyboard } from "../components/VirtualKeyboard.js";
import { ZcashLogo } from "../components/ZcashLogo.js";

interface GameScreenProps {
  onExit: () => void;
  onShowRanking: () => void;
  /**
   * Quiz a jogar (quando veio da escolha de nível). Se ausente, o main cai no
   * quiz ATIVO — preservando o comportamento antigo.
   */
  quizId?: string | null;
}

type Phase =
  | { name: "welcome" }
  | { name: "playing"; run: StartedRunDto; startedAt: number }
  | { name: "result"; result: RunResultDto };

/**
 * Tela de jogo do Quiz. Três fases encadeadas:
 *  - welcome: nome (obrigatório) + carteira (opcional).
 *  - playing: perguntas uma a uma. Timer POR PERGUNTA que acumula (pausa ao
 *    sair, retoma ao voltar) e PARA ao confirmar. O painel de status fica
 *    SEMPRE visível (grade + contadores); com mais de 10 perguntas vira um
 *    carrossel que rola sozinho com fade. Confirmar já avança para a próxima;
 *    o acerto/erro é comunicado apenas pelo carrossel (verde ✓ / vermelho ✗).
 *  - result: pontuação, acertos, tempo e posição no ranking.
 */
export function GameScreen({ onExit, onShowRanking, quizId }: GameScreenProps) {
  const api = window.gamehub;
  const [phase, setPhase] = useState<Phase>({ name: "welcome" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(playerName: string, wallet: string | null) {
    setBusy(true);
    setError(null);
    const res = await api.game.start({ playerName, wallet, quizId: quizId ?? null });
    if (res.ok) {
      if (res.data.questions.length === 0) {
        setError("Este quiz não tem perguntas.");
      } else {
        setPhase({ name: "playing", run: res.data, startedAt: Date.now() });
      }
    } else {
      setError(res.error.message);
    }
    setBusy(false);
  }

  /**
   * Finaliza a partida. A duração enviada é a SOMA do tempo por pergunta
   * (não o relógio de parede), que é o critério de desempate do ranking.
   */
  async function finish(runId: string, totalPlayedMs: number) {
    const res = await api.game.finish(runId, totalPlayedMs);
    if (res.ok) {
      setPhase({ name: "result", result: res.data });
    } else {
      setError(res.error.message);
    }
  }

  if (phase.name === "welcome") {
    return (
      <WelcomeStage
        busy={busy}
        error={error}
        onStart={start}
        onExit={onExit}
      />
    );
  }

  if (phase.name === "playing") {
    return (
      <PlayingStage
        run={phase.run}
        onFinished={(totalPlayedMs) =>
          void finish(phase.run.runId, totalPlayedMs)
        }
      />
    );
  }

  return (
    <ResultStage
      result={phase.result}
      onExit={onExit}
      onShowRanking={onShowRanking}
    />
  );
}

/** Fase 1: entrada de nome e carteira. */
function WelcomeStage({
  busy,
  error,
  onStart,
  onExit,
}: {
  busy: boolean;
  error: string | null;
  onStart: (name: string, wallet: string | null) => void;
  onExit: () => void;
}) {
  const [name, setName] = useState("");
  const [wallet, setWallet] = useState("");
  // Qual campo o teclado virtual está editando (null = teclado fechado).
  // Começa fechado: o teclado só aparece quando o jogador toca num campo.
  const [activeField, setActiveField] = useState<"name" | "wallet" | null>(
    null,
  );
  // Se a captura de carteira está habilitada (config do admin).
  const [walletEnabled, setWalletEnabled] = useState(true);

  useEffect(() => {
    void (async () => {
      const res = await window.gamehub.getPublicSettings();
      if (res.ok) setWalletEnabled(res.data.walletCaptureEnabled);
    })();
  }, []);

  const canStart = name.trim().length > 0 && !busy;

  const activeValue = activeField === "name" ? name : wallet;
  const setActiveValue = (v: string) =>
    activeField === "name" ? setName(v) : setWallet(v);
  const activeMax = activeField === "name" ? 60 : 512;

  return (
    <div className={`app app-center ${activeField ? "app-with-kb" : ""}`}>
      <div className="card card-admin card-anim">
        <h1 className="title">
          <ZcashLogo /> Vamos jogar!
        </h1>
        <p className="subtitle-sm">Toque no campo e digite seu nome.</p>

        <input
          className={`input ${activeField === "name" ? "input-active" : ""}`}
          placeholder="Seu nome *"
          value={name}
          readOnly
          onFocus={() => setActiveField("name")}
          onClick={() => setActiveField("name")}
        />
        {walletEnabled && (
          <input
            className={`input ${activeField === "wallet" ? "input-active" : ""}`}
            placeholder="Carteira Zcash (opcional — para prêmios)"
            value={wallet}
            readOnly
            onFocus={() => setActiveField("wallet")}
            onClick={() => setActiveField("wallet")}
          />
        )}

        {error && <p className="error-sm">{error}</p>}

        <div className="btn-row">
          <button className="button ghost" onClick={onExit} disabled={busy}>
            Voltar
          </button>
          <button
            className="button"
            onClick={() => onStart(name.trim(), wallet.trim() || null)}
            disabled={!canStart}
          >
            {busy ? "Iniciando…" : "Começar"}
          </button>
        </div>
      </div>

      {activeField && (
        <VirtualKeyboard
          value={activeValue}
          onChange={setActiveValue}
          maxLength={activeMax}
          onEnter={() => {
            // Enter no nome pula para a carteira; na carteira, fecha o teclado.
            if (activeField === "name") setActiveField("wallet");
            else setActiveField(null);
          }}
          onClose={() => setActiveField(null)}
        />
      )}
    </div>
  );
}

/**
 * Estado de cada pergunta durante a partida.
 * - chosen: opção selecionada (ainda não confirmada) ou confirmada
 * - confirmed: se já travou (não pode mudar)
 * - correct: se a resposta confirmada estava certa (só o booleano; nunca a
 *   resposta correta em si)
 * - accumMs: tempo ACUMULADO gasto nessa pergunta, em ms. Cresce enquanto a
 *   pergunta está ativa e não confirmada; congela ao sair; para de vez ao
 *   confirmar.
 */
interface QuestionState {
  chosen: number | null;
  confirmed: boolean;
  correct: boolean | null;
  accumMs: number;
}

/** Acima deste total de perguntas, a grade de status rola como carrossel. */
const CAROUSEL_THRESHOLD = 10;
/** Quantas células o carrossel mostra por "página". */
const CAROUSEL_WINDOW = 10;
/** Intervalo (ms) entre trocas de página do carrossel. */
const CAROUSEL_INTERVAL = 2600;

/** Fase 2: perguntas com timer acumulado, status sempre visível e auto-avanço. */
function PlayingStage({
  run,
  onFinished,
}: {
  run: StartedRunDto;
  onFinished: (totalPlayedMs: number) => void;
}) {
  const api = window.gamehub;
  const total = run.questions.length;
  const [index, setIndex] = useState(0);
  // Fronteira de navegação: a pergunta mais avançada que o jogador alcançou.
  // O Voltar só permite recuar UM passo a partir dela (rever a anterior); da
  // pergunta anterior não dá para continuar descendo pela cadeia.
  const [currentIndex, setCurrentIndex] = useState(0);
  const [busy, setBusy] = useState(false);

  // Estado de cada pergunta (persiste ao navegar voltar/avançar).
  const [states, setStates] = useState<QuestionState[]>(() =>
    run.questions.map(() => ({
      chosen: null,
      confirmed: false,
      correct: null,
      accumMs: 0,
    })),
  );

  // Marca de tempo do último "tick" contabilizado para a pergunta atual.
  const tickRef = useRef<number>(Date.now());
  // Força re-render periódico para o timer visual andar (não guarda tempo).
  const [, forceTick] = useState(0);

  const question = run.questions[index]!;
  const state = states[index]!;
  // "Última" para fins de finalizar: baseado na fronteira alcançada.
  const isLast = currentIndex === total - 1;
  // Se o jogador está vendo a pergunta anterior (um passo atrás da fronteira).
  const viewingPrev = index === currentIndex - 1;
  const counting = !state.confirmed;

  // Quantas perguntas já foram respondidas (para o resumo "X/N respondidas").
  const answered = states.filter((s) => s.confirmed).length;

  /** Fecha o saldo de tempo da pergunta atual em accumMs e reinicia o tick. */
  function flushElapsed() {
    const now = Date.now();
    const delta = now - tickRef.current;
    tickRef.current = now;
    if (delta <= 0) return;
    setStates((prev) => {
      const cur = prev[index]!;
      if (cur.confirmed) return prev;
      const next = [...prev];
      next[index] = { ...cur, accumMs: cur.accumMs + delta };
      return next;
    });
  }

  // Ao entrar numa pergunta, reinicia o tick (retoma a contagem de onde parou).
  useEffect(() => {
    tickRef.current = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Tick visual: a cada 250ms fecha o saldo em accumMs (se contando) e re-renderiza.
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => {
      flushElapsed();
      forceTick((n) => n + 1);
    }, 250);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, counting]);

  /**
   * Navega entre a pergunta atual (fronteira) e a imediatamente anterior.
   * Fecha o tempo da pergunta atual antes de trocar. Só são permitidos dois
   * alvos: a fronteira (currentIndex) e um passo atrás (currentIndex - 1).
   */
  function goTo(target: number) {
    if (target < 0 || target >= total) return;
    // Bloqueia qualquer salto fora da janela [currentIndex - 1, currentIndex].
    if (target < currentIndex - 1 || target > currentIndex) return;
    flushElapsed();
    setIndex(target);
  }

  function setChosen(pos: number) {
    if (state.confirmed) return; // travada
    setStates((prev) => {
      const next = [...prev];
      next[index] = { ...next[index]!, chosen: pos };
      return next;
    });
  }

  /**
   * Confirma a resposta da pergunta atual, trava o tempo e AVANÇA direto para a
   * próxima (se não for a última). O feedback de acerto/erro é dado só pelo
   * carrossel de status — não há mais tela intermediária.
   */
  async function confirm() {
    if (state.chosen === null || state.confirmed || busy) return;
    setBusy(true);
    const now = Date.now();
    const finalAccum = state.accumMs + Math.max(0, now - tickRef.current);
    tickRef.current = now;
    const res = await api.game.submitAnswer({
      runId: run.runId,
      runQuestionId: question.runQuestionId,
      chosenPosition: state.chosen,
      answerMs: finalAccum,
    });
    if (res.ok) {
      setStates((prev) => {
        const next = [...prev];
        next[index] = {
          ...next[index]!,
          confirmed: true,
          correct: res.data.isCorrect,
          accumMs: finalAccum,
        };
        return next;
      });
      // Auto-avanço: se não é a última, pula para a próxima pergunta e move a
      // fronteira de navegação junto.
      if (!isLast) {
        const nextIdx = Math.min(index + 1, total - 1);
        setIndex(nextIdx);
        setCurrentIndex(nextIdx);
      }
    }
    setBusy(false);
  }

  function finish() {
    if (busy) return;
    setBusy(true);
    flushElapsed();
    setStates((prev) => {
      const totalMs = prev.reduce((sum, s) => sum + s.accumMs, 0);
      onFinished(totalMs);
      return prev;
    });
  }

  // Segundos exibidos da pergunta atual (acumulado + fração corrente).
  const liveMs = counting ? Math.max(0, Date.now() - tickRef.current) : 0;
  const shownSec = Math.floor((state.accumMs + liveMs) / 1000);

  const over = shownSec > question.timeSec;
  const timerClass = over
    ? "timer-over"
    : shownSec > question.timeSec * 0.6
      ? "timer-warn"
      : "";

  return (
    <div className="game">
      <div className="game-top">
        <span className="status-summary">
          {answered}/{total} respondidas
        </span>
        <span className={`q-timer ${timerClass}`}>
          ⏱ {shownSec}s {over ? "" : `/ ${question.timeSec}s`}
        </span>
      </div>

      {/* Painel de status SEMPRE visível: grade/carrossel de perguntas. */}
      <StatusPanel states={states} currentIndex={index} />

      <h1 className="q-prompt">{question.prompt}</h1>

      <div className="q-options q-options-single">
        {question.options.map((o) => {
          const isChosen = state.chosen === o.position;
          const locked = state.confirmed;
          return (
            <button
              key={o.position}
              className={`q-option ${isChosen ? "q-selected" : ""} ${
                locked ? "q-locked" : ""
              }`}
              onClick={() => setChosen(o.position)}
              disabled={locked}
            >
              {o.text}
            </button>
          );
        })}
      </div>

      <div className="q-nav">
        {/* Voltar: só a partir da fronteira, recuando UM passo. Na pergunta
            anterior, o botão fica travado (não dá para continuar descendo). */}
        <button
          className="button ghost"
          onClick={() => goTo(currentIndex - 1)}
          disabled={currentIndex === 0 || viewingPrev}
        >
          ← Voltar
        </button>

        {viewingPrev ? (
          /* Revendo a pergunta anterior: só volta para a pergunta atual. */
          <button className="button" onClick={() => goTo(currentIndex)}>
            Próxima →
          </button>
        ) : !state.confirmed ? (
          <button
            className="button"
            onClick={() => void confirm()}
            disabled={state.chosen === null || busy}
          >
            Confirmar
          </button>
        ) : isLast ? (
          <button
            className="button"
            onClick={() => finish()}
            disabled={busy}
          >
            Finalizar
          </button>
        ) : (
          <button className="button" onClick={() => goTo(currentIndex)}>
            Próxima →
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Painel de status sempre visível: a grade de perguntas (indicador de ✓/✗ e da
 * pergunta atual). Até CAROUSEL_THRESHOLD perguntas exibe todas de uma vez;
 * acima disso rola uma "janela" de células por vez, com fade in/out, avançando
 * sozinha e acompanhando a pergunta atual. As células são apenas indicador
 * (não navegam ao toque).
 */
function StatusPanel({
  states,
  currentIndex,
}: {
  states: QuestionState[];
  currentIndex: number;
}) {
  const total = states.length;
  const carousel = total > CAROUSEL_THRESHOLD;

  // Página atual do carrossel (bloco de CAROUSEL_WINDOW células).
  const pageCount = Math.ceil(total / CAROUSEL_WINDOW);
  const [page, setPage] = useState(0);
  // Controla o fade: true = visível, false = esmaecido durante a troca.
  const [visible, setVisible] = useState(true);

  // Página onde está a pergunta atual (para o carrossel segui-la).
  const currentPage = Math.floor(currentIndex / CAROUSEL_WINDOW);

  // Quando a pergunta atual muda de página, salta para ela (com fade).
  useEffect(() => {
    if (!carousel) return;
    if (currentPage !== page) {
      setVisible(false);
      const t = setTimeout(() => {
        setPage(currentPage);
        setVisible(true);
      }, 320);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, carousel]);

  // Auto-rotação: avança as páginas sozinho, em loop, com fade.
  useEffect(() => {
    if (!carousel || pageCount <= 1) return;
    const timer = setInterval(() => {
      setVisible(false);
      setTimeout(() => {
        setPage((p) => (p + 1) % pageCount);
        setVisible(true);
      }, 320);
    }, CAROUSEL_INTERVAL);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carousel, pageCount]);

  // Células a exibir: todas, ou só a janela da página atual.
  const startCell = carousel ? page * CAROUSEL_WINDOW : 0;
  const endCell = carousel ? Math.min(startCell + CAROUSEL_WINDOW, total) : total;

  const cells = [];
  for (let i = startCell; i < endCell; i++) {
    const s = states[i]!;
    cells.push(
      <span
        key={i}
        className={`status-cell ${
          s.correct === true
            ? "cell-ok"
            : s.correct === false
              ? "cell-err"
              : "cell-pending"
        } ${i === currentIndex ? "cell-current" : ""}`}
      >
        {i + 1}
        {s.correct === true ? " ✓" : s.correct === false ? " ✗" : ""}
      </span>,
    );
  }

  return (
    <div className="status-bare">
      <div
        className={`status-grid status-grid-center ${
          carousel ? "status-carousel" : ""
        } ${carousel && !visible ? "status-fade-out" : "status-fade-in"}`}
      >
        {cells}
      </div>
      {carousel && pageCount > 1 && (
        <div className="status-dots">
          {Array.from({ length: pageCount }, (_, p) => (
            <span
              key={p}
              className={`status-dot ${p === page ? "dot-active" : ""}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Fase 3: resultado final. */
function ResultStage({
  result,
  onExit,
  onShowRanking,
}: {
  result: RunResultDto;
  onExit: () => void;
  onShowRanking: () => void;
}) {
  return (
    <div className="app">
      <div className="card">
        <h1 className="title">🎉 Fim de jogo!</h1>
        <div className="result-score">{result.points}</div>
        <p className="subtitle-sm">pontos</p>

        <div className="result-stats">
          <div>
            <strong>{result.correct}</strong>/{result.total} acertos
          </div>
          <div>{(result.durationMs / 1000).toFixed(3)}s de duração</div>
          {result.rankPosition && (
            <div className="result-rank">
              🏆 {result.rankPosition}º no ranking
            </div>
          )}
        </div>

        <div className="btn-row">
          <button className="button ghost" onClick={onShowRanking}>
            🏆 Ranking
          </button>
          <button className="button" onClick={onExit}>
            Voltar ao início
          </button>
        </div>
      </div>
    </div>
  );
}