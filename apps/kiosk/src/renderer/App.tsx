import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAdminGesture } from "./hooks/useAdminGesture";
import { LoginScreen } from "./screens/LoginScreen";
import { DashboardScreen } from "./screens/DashboardScreen";
import { QuizManagerScreen } from "./screens/QuizManagerScreen";
import { ErrorProvider } from "./context/ErrorContext";
import { GameScreen } from "./screens/GameScreen";
import { RankingScreen } from "./screens/RankingScreen";
import { ZcashLogo } from "./components/ZcashLogo";
import { Screensaver } from "./components/Screensaver";

type View =
  | { name: "public" }
  | { name: "playing"; quizId: string | null }
  | { name: "ranking"; quizId: string | null }
  | { name: "login" }
  | { name: "admin"; token: string; username: string }
  | { name: "quizManager"; token: string; username: string };

/**
 * Raiz do app. Roteia entre a face PÚBLICA (ranking na TV) e a face ADMIN
 * (revelada pelo gesto secreto → login → dashboard).
 */
export function App() {
  const api = window.gamehub;
  const [view, setView] = useState<View>({ name: "public" });

  // Gesto secreto revela o login (só quando estamos na tela pública).
  const reveal = useCallback(() => {
    setView((v) => (v.name === "public" ? { name: "login" } : v));
  }, []);
  useAdminGesture(reveal);

  // --- Screensaver (protetor de tela em stand-by) ---
  //
  // Um timer de inatividade global. Qualquer interação (toque, mouse, tecla)
  // reinicia a contagem. Ao estourar, se o screensaver estiver habilitado e
  // houver vídeos, mostramos o overlay. A saída (toque duplo) volta para a home.
  const [screensaver, setScreensaver] = useState<ScreensaverPublicDto | null>(
    null,
  );
  const [showSaver, setShowSaver] = useState(false);
  const idleTimer = useRef<number | null>(null);
  const showSaverRef = useRef(false);
  showSaverRef.current = showSaver;

  // Carrega a config do screensaver uma vez (e reusa). O player usa os vídeos
  // e o modo daqui.
  useEffect(() => {
    void (async () => {
      const res = await api.getScreensaverPublic();
      if (res.ok) setScreensaver(res.data);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Instala o timer de inatividade. Recriado quando a config muda (idleSec).
  useEffect(() => {
    const cfg = screensaver?.config;
    const canRun =
      !!cfg && cfg.enabled && (screensaver?.videos.length ?? 0) > 0;

    function clearIdle() {
      if (idleTimer.current !== null) {
        window.clearTimeout(idleTimer.current);
        idleTimer.current = null;
      }
    }

    function arm() {
      clearIdle();
      if (!canRun) return;
      idleTimer.current = window.setTimeout(() => {
        // Só ativa se ainda não estiver mostrando e não estivermos no admin.
        setView((v) => {
          const inAdmin =
            v.name === "login" ||
            v.name === "admin" ||
            v.name === "quizManager";
          if (!inAdmin && !showSaverRef.current) setShowSaver(true);
          return v;
        });
      }, (cfg!.idleSec ?? 60) * 1000);
    }

    function onActivity() {
      // Enquanto o screensaver está visível, a interação é tratada por ele
      // (toque duplo); aqui só rearmamos quando ele NÃO está visível.
      if (!showSaverRef.current) arm();
    }

    if (canRun) {
      arm();
      window.addEventListener("pointerdown", onActivity);
      window.addEventListener("mousemove", onActivity);
      window.addEventListener("keydown", onActivity);
      window.addEventListener("touchstart", onActivity);
    }
    return () => {
      clearIdle();
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("mousemove", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("touchstart", onActivity);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screensaver]);

  // Sai do screensaver: esconde o overlay e volta para a home.
  const exitScreensaver = useCallback(() => {
    setShowSaver(false);
    setView({ name: "public" });
  }, []);

  if (!api) {
    return (
      <div className="app">
        <div className="card">
          <p className="error">⚠️ A ponte (window.gamehub) não está disponível.</p>
        </div>
      </div>
    );
  }

  // Conteúdo da tela atual. Envolvido abaixo num wrapper com key={view.name}
  // para que a transição de entrada dispare a cada troca de tela.
  let screen: ReactNode;

  if (view.name === "login") {
    screen = (
      <LoginScreen
        onAuthenticated={(token, username) =>
          setView({ name: "admin", token, username })
        }
        onCancel={() => setView({ name: "public" })}
      />
    );
  } else if (view.name === "admin") {
    screen = (
      <ErrorProvider>
        <DashboardScreen
          token={view.token}
          username={view.username}
          onLogout={() => setView({ name: "public" })}
          onManageQuiz={() =>
            setView({
              name: "quizManager",
              token: view.token,
              username: view.username,
            })
          }
        />
      </ErrorProvider>
    );
  } else if (view.name === "quizManager") {
    screen = (
      <ErrorProvider>
        <QuizManagerScreen
          token={view.token}
          onBack={() =>
            setView({
              name: "admin",
              token: view.token,
              username: view.username,
            })
          }
        />
      </ErrorProvider>
    );
  } else if (view.name === "playing") {
    screen = (
      <GameScreen
        quizId={view.quizId}
        onExit={() => setView({ name: "public" })}
        onShowRanking={() =>
          setView({ name: "ranking", quizId: view.quizId })
        }
      />
    );
  } else if (view.name === "ranking") {
    screen = (
      <RankingScreen
        initialQuizId={view.quizId}
        onBack={() => setView({ name: "public" })}
      />
    );
  } else {
    screen = (
      <PublicScreen
        onPlay={(quizId) => setView({ name: "playing", quizId })}
        onShowRanking={() => setView({ name: "ranking", quizId: null })}
      />
    );
  }

  return (
    <>
      <div key={view.name} className="screen-anim">
        {screen}
      </div>
      {showSaver && screensaver && (
        <Screensaver
          videos={screensaver.videos}
          mode={screensaver.config.mode}
          muted={screensaver.config.muted}
          onExit={exitScreensaver}
        />
      )}
    </>
  );
}

/**
 * Tela pública (Home). Duas configurações possíveis:
 *
 *  - COM NÍVEIS: se o admin cadastrou níveis jogáveis, a tela mostra um botão
 *    por nível (Fácil / Médio / Difícil, ou o que o admin nomear). Tocar um
 *    nível inicia a partida do quiz vinculado àquele nível.
 *  - SEM NÍVEIS: comportamento antigo — um único botão JOGAR que usa o quiz
 *    ATIVO. Assim, se ninguém configurar níveis, nada muda.
 *
 * onPlay recebe o quizId escolhido (ou null, quando é o botão JOGAR do quiz
 * ativo — o main resolve o ativo nesse caso).
 */
function PublicScreen({
  onPlay,
  onShowRanking,
}: {
  onPlay: (quizId: string | null) => void;
  onShowRanking: () => void;
}) {
  const api = window.gamehub;
  const [quiz, setQuiz] = useState<QuizSummaryDto | null>(null);
  const [levels, setLevels] = useState<PublicLevelDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      // Busca níveis e quiz ativo em paralelo.
      const [levelsRes, quizRes] = await Promise.all([
        api.getPublicLevels(),
        api.getActiveQuiz(),
      ]);
      if (levelsRes.ok) setLevels(levelsRes.data);
      if (quizRes.ok) setQuiz(quizRes.data);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasLevels = levels.length > 0;

  return (
    <div className="app">
      {/* Alvo invisível do gesto de toque no canto superior esquerdo. */}
      <div className="admin-corner" aria-hidden="true" />
      <div className="card">
        <h1 className="title">
          <ZcashLogo /> ZecQuiz
        </h1>
        <p className="subtitle">
          {loading
            ? "Carregando…"
            : hasLevels
              ? "Escolha o nível"
              : quiz
                ? quiz.title
                : "Nenhum quiz ativo no momento"}
        </p>

        {!loading && hasLevels && (
          <div className="level-list">
            {levels.map((lvl) => (
              <button
                key={lvl.id}
                className="button button-level"
                onClick={() => onPlay(lvl.quizId)}
              >
                {lvl.label}
              </button>
            ))}
          </div>
        )}

        {!loading && !hasLevels && quiz && (
          <button
            className="button button-play"
            onClick={() => onPlay(null)}
          >
            ▶ JOGAR
          </button>
        )}

        <button className="button button-rank" onClick={onShowRanking}>
          🏆 Ranking
        </button>
      </div>
    </div>
  );
}