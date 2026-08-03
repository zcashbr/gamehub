import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useAdminGesture } from "./hooks/useAdminGesture";
import { LoginScreen } from "./screens/LoginScreen";
import { DashboardScreen } from "./screens/DashboardScreen";
import { QuizManagerScreen } from "./screens/QuizManagerScreen";
import { GameScreen } from "./screens/GameScreen";
import { RankingScreen } from "./screens/RankingScreen";
import { ZcashLogo } from "./components/ZcashLogo";

type View =
  | { name: "public" }
  | { name: "playing" }
  | { name: "ranking" }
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
    );
  } else if (view.name === "quizManager") {
    screen = (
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
    );
  } else if (view.name === "playing") {
    screen = (
      <GameScreen
        onExit={() => setView({ name: "public" })}
        onShowRanking={() => setView({ name: "ranking" })}
      />
    );
  } else if (view.name === "ranking") {
    screen = <RankingScreen onBack={() => setView({ name: "public" })} />;
  } else {
    screen = (
      <PublicScreen
        onPlay={() => setView({ name: "playing" })}
        onShowRanking={() => setView({ name: "ranking" })}
      />
    );
  }

  return (
    <div key={view.name} className="screen-anim">
      {screen}
    </div>
  );
}

/** Tela pública (Home): título, jogar e acesso ao ranking. */
function PublicScreen({
  onPlay,
  onShowRanking,
}: {
  onPlay: () => void;
  onShowRanking: () => void;
}) {
  const api = window.gamehub;
  const [quiz, setQuiz] = useState<QuizSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      const quizRes = await api.getActiveQuiz();
      if (quizRes.ok) setQuiz(quizRes.data);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
            : quiz
              ? quiz.title
              : "Nenhum quiz ativo no momento"}
        </p>

        {quiz && (
          <button className="button button-play" onClick={onPlay}>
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