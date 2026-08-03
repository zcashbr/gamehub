import { useEffect, useState } from "react";

interface DashboardScreenProps {
  token: string;
  username: string;
  onLogout: () => void;
  onManageQuiz: () => void;
}

/**
 * Painel do administrador: métricas do jogo lidas do banco (via sessão).
 */
export function DashboardScreen({
  token,
  username,
  onLogout,
  onManageQuiz,
}: DashboardScreenProps) {
  const api = window.gamehub;
  const [data, setData] = useState<DashboardDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [walletCapture, setWalletCapture] = useState<boolean | null>(null);
  // Fluxo de reset do ranking: modal de confirmação + estado de execução.
  const [showReset, setShowReset] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  async function loadSettings() {
    const res = await api.settings.get(token);
    if (res.ok) setWalletCapture(res.data.walletCaptureEnabled);
  }

  async function toggleWallet() {
    if (walletCapture === null) return;
    const next = !walletCapture;
    setWalletCapture(next); // otimista
    const res = await api.settings.setWalletCapture(token, next);
    if (!res.ok) {
      setWalletCapture(!next); // reverte em caso de erro
      setError(res.error.message);
    }
  }

  async function load() {
    setLoading(true);
    setError(null);
    const res = await api.getDashboard(token, "quiz");
    if (res.ok) setData(res.data);
    else setError(res.error.message);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    void loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function logout() {
    await api.auth.logout(token);
    onLogout();
  }

  /**
   * Reset do ranking: primeiro exporta um backup CSV (diálogo "Salvar como");
   * se o usuário salvar, apaga todas as partidas. Se cancelar o "Salvar como",
   * NADA é apagado (protege contra perda acidental). Quizzes e perguntas ficam.
   */
  async function confirmReset() {
    setResetBusy(true);
    setResetMsg(null);
    setError(null);

    const exp = await api.ranking.exportCsv(token);
    if (!exp.ok) {
      setError(exp.error.message);
      setResetBusy(false);
      return;
    }
    if (!exp.data.saved) {
      // Usuário cancelou o "Salvar como" — aborta sem apagar nada.
      setResetMsg("Backup cancelado. Nada foi apagado.");
      setResetBusy(false);
      return;
    }

    const cleared = await api.ranking.clear(token);
    if (!cleared.ok) {
      setError(cleared.error.message);
      setResetBusy(false);
      return;
    }

    setResetMsg(
      `Backup salvo (${exp.data.count} partidas) e ranking zerado (${cleared.data.deleted} apagadas).`,
    );
    setResetBusy(false);
    setShowReset(false);
    await load(); // atualiza as métricas (agora zeradas)
  }

  const m = data?.metrics;

  return (
    <div className="dash">
      <header className="dash-header">
        <div>
          <h1 className="title-sm">📊 Painel do Administrador</h1>
          <p className="hint">Conectado como {username}</p>
        </div>
        <div className="btn-row">
          <button className="button" onClick={onManageQuiz}>
            📝 Gerenciar Quiz
          </button>
          <button className="button ghost" onClick={() => void load()}>
            Atualizar
          </button>
          <button className="button ghost" onClick={() => void logout()}>
            Sair
          </button>
        </div>
      </header>

      {loading ? (
        <p className="hint">Carregando métricas…</p>
      ) : error ? (
        <p className="error-sm">{error}</p>
      ) : m ? (
        <>
          <div className="metrics-grid">
            <Metric label="Partidas" value={m.totalRuns} />
            <Metric label="Jogadores únicos" value={m.uniquePlayers} />
            <Metric label="Média de acertos" value={m.avgCorrect} />
            <Metric label="Duração média" value={`${m.avgDurationMin} min`} />
            <Metric label="Melhor pontuação" value={m.bestScore} />
            <Metric label="Melhor jogador" value={m.bestPlayer ?? "—"} />
          </div>

          <h2 className="rank-title">🧠 Perguntas mais difíceis</h2>
          {data!.hardestQuestions.length === 0 ? (
            <p className="hint">Ainda sem dados de respostas.</p>
          ) : (
            <ul className="hard-list">
              {data!.hardestQuestions.map((q, i) => (
                <li key={i} className="hard-row">
                  <span className="hard-prompt">{q.prompt}</span>
                  <span className="hard-rate">
                    {Math.round(q.correctRate * 100)}% de acerto
                  </span>
                  <span className="hard-count">{q.timesAnswered}x</span>
                </li>
              ))}
            </ul>
          )}

          <h2 className="rank-title">⚙️ Configurações</h2>
          <div className="setting-row">
            <div>
              <div className="setting-name">Capturar carteira Zcash</div>
              <div className="setting-desc">
                Quando ligado, os jogadores podem informar uma carteira para
                prêmios na tela inicial.
              </div>
            </div>
            <button
              className={`toggle ${walletCapture ? "toggle-on" : "toggle-off"}`}
              onClick={() => void toggleWallet()}
              disabled={walletCapture === null}
              aria-pressed={walletCapture ?? false}
            >
              <span className="toggle-knob" />
              <span className="toggle-label">
                {walletCapture === null
                  ? "…"
                  : walletCapture
                    ? "Ligado"
                    : "Desligado"}
              </span>
            </button>
          </div>

          <div className="setting-row setting-danger">
            <div>
              <div className="setting-name">Resetar ranking</div>
              <div className="setting-desc">
                Salva um backup (CSV) das partidas e depois apaga todas as
                pontuações. Os quizzes e as perguntas são mantidos.
              </div>
            </div>
            <button
              className="button button-danger"
              onClick={() => {
                setResetMsg(null);
                setShowReset(true);
              }}
            >
              Resetar ranking
            </button>
          </div>
          {resetMsg && <p className="ok-msg">✅ {resetMsg}</p>}
        </>
      ) : null}

      {/* Modal de confirmação do reset. */}
      {showReset && (
        <div
          className="modal-overlay"
          onClick={() => !resetBusy && setShowReset(false)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 className="title-sm">Resetar ranking?</h2>
            <p className="setting-desc" style={{ marginBottom: "1.25rem" }}>
              Primeiro será aberta a janela <strong>“Salvar como”</strong> para
              você guardar o backup em CSV. Depois de salvar, todas as partidas
              e pontuações serão <strong>apagadas</strong>. Os quizzes e as
              perguntas <strong>não</strong> são afetados. Se cancelar o backup,
              nada é apagado.
            </p>
            <div className="btn-row">
              <button
                className="button ghost"
                onClick={() => setShowReset(false)}
                disabled={resetBusy}
              >
                Cancelar
              </button>
              <button
                className="button button-danger"
                onClick={() => void confirmReset()}
                disabled={resetBusy}
              >
                {resetBusy ? "Processando…" : "Salvar backup e apagar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="metric-card">
      <div className="metric-value">{value}</div>
      <div className="metric-label">{label}</div>
    </div>
  );
}