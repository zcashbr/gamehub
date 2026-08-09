import { useEffect, useState } from "react";
import { useError } from "../context/ErrorContext";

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
  const { showError } = useError();
  const [data, setData] = useState<DashboardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [walletCapture, setWalletCapture] = useState<boolean | null>(null);
  const [rankingSplit, setRankingSplit] = useState<boolean | null>(null);
  // Fluxo de reset do ranking: modal de confirmação + estado de execução.
  const [showReset, setShowReset] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  async function loadSettings() {
    const res = await api.settings.get(token);
    if (res.ok) {
      setWalletCapture(res.data.walletCaptureEnabled);
      setRankingSplit(res.data.rankingSplitByLevel ?? false);
    }
  }

  async function toggleRankingSplit() {
    if (rankingSplit === null) return;
    const next = !rankingSplit;
    setRankingSplit(next); // otimista
    const res = await api.adminRanking.setSplitByLevel(token, next);
    if (!res.ok) {
      setRankingSplit(!next); // reverte
      showError(res.error);
    }
  }

  async function toggleWallet() {
    if (walletCapture === null) return;
    const next = !walletCapture;
    setWalletCapture(next); // otimista
    const res = await api.settings.setWalletCapture(token, next);
    if (!res.ok) {
      setWalletCapture(!next); // reverte em caso de erro
      showError(res.error);
    }
  }

  async function load() {
    setLoading(true);
    const res = await api.getDashboard(token, "quiz");
    if (res.ok) setData(res.data);
    else showError(res.error);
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

    const exp = await api.ranking.exportCsv(token);
    if (!exp.ok) {
      showError(exp.error);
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
      showError(cleared.error);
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

          <div className="setting-row">
            <div>
              <div className="setting-name">Separar ranking por nível</div>
              <div className="setting-desc">
                Quando ligado, o ranking mostra uma aba por nível cadastrado.
                Desligado, mostra um ranking único com todas as partidas.
              </div>
            </div>
            <button
              className={`toggle ${rankingSplit ? "toggle-on" : "toggle-off"}`}
              onClick={() => void toggleRankingSplit()}
              disabled={rankingSplit === null}
              aria-pressed={rankingSplit ?? false}
            >
              <span className="toggle-knob" />
              <span className="toggle-label">
                {rankingSplit === null
                  ? "…"
                  : rankingSplit
                    ? "Por nível"
                    : "Único"}
              </span>
            </button>
          </div>

          <LevelsPanel token={token} />

          <ScreensaverPanel token={token} />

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

/**
 * Painel de gestão de NÍVEIS da tela inicial.
 *
 * Cada nível aponta para um quiz existente. O admin pode:
 *  - criar um nível (rótulo + quiz vinculado);
 *  - renomear (edição inline do rótulo);
 *  - habilitar/desabilitar (sem apagar);
 *  - reordenar (subir/descer — a ordem vira a dos botões na TV);
 *  - remover.
 *
 * Regra "um quiz = um nível": um quiz já vinculado não aparece na lista de
 * opções ao criar/trocar. Um nível cujo quiz tem 0 perguntas fica marcado como
 * não jogável (não aparece na TV, mesmo habilitado).
 */
function LevelsPanel({ token }: { token: string }) {
  const api = window.gamehub;
  const { showError } = useError();
  const [levels, setLevels] = useState<AdminLevelDto[]>([]);
  const [quizzes, setQuizzes] = useState<AdminQuizDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Form de criação.
  const [newLabel, setNewLabel] = useState("");
  const [newQuizId, setNewQuizId] = useState("");

  async function load() {
    setLoading(true);
    const [lvRes, qzRes] = await Promise.all([
      api.adminLevels.list(token),
      api.adminQuiz.list(token),
    ]);
    if (lvRes.ok) setLevels(lvRes.data);
    else showError(lvRes.error);
    if (qzRes.ok) setQuizzes(qzRes.data);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Quizzes ainda não usados por nenhum nível (para o seletor de criação).
  const usedQuizIds = new Set(levels.map((l) => l.quizId));
  const availableQuizzes = quizzes.filter((q) => !usedQuizIds.has(q.id));

  async function createLevel() {
    if (!newLabel.trim() || !newQuizId) return;
    setBusy(true);
    const res = await api.adminLevels.create(token, {
      label: newLabel.trim(),
      quizId: newQuizId,
    });
    if (res.ok) {
      setNewLabel("");
      setNewQuizId("");
      await load();
    } else {
      showError(res.error);
    }
    setBusy(false);
  }

  async function rename(levelId: string, label: string) {
    const res = await api.adminLevels.update(token, levelId, { label });
    if (res.ok) await load();
    else showError(res.error);
  }

  async function toggleEnabled(l: AdminLevelDto) {
    const res = await api.adminLevels.update(token, l.id, {
      isEnabled: !l.isEnabled,
    });
    if (res.ok) await load();
    else showError(res.error);
  }

  async function remove(levelId: string) {
    const res = await api.adminLevels.remove(token, levelId);
    if (res.ok) await load();
    else showError(res.error);
  }

  async function move(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= levels.length) return;
    const ids = levels.map((l) => l.id);
    const tmp = ids[index];
    ids[index] = ids[target];
    ids[target] = tmp;
    setBusy(true);
    const res = await api.adminLevels.reorder(token, ids);
    if (res.ok) setLevels(res.data);
    else showError(res.error);
    setBusy(false);
  }

  return (
    <>
      <h2 className="rank-title">🎚️ Níveis da tela inicial</h2>
      <p className="setting-desc" style={{ marginBottom: "0.75rem" }}>
        Cada nível aparece como um botão na tela inicial e joga o quiz vinculado.
        Sem nenhum nível cadastrado, a tela mostra o botão “JOGAR” do quiz ativo.
      </p>


      {loading ? (
        <p className="hint">Carregando níveis…</p>
      ) : (
        <>
          {levels.length === 0 ? (
            <p className="hint">Nenhum nível cadastrado ainda.</p>
          ) : (
            <ul className="level-admin-list">
              {levels.map((l, i) => (
                <li key={l.id} className="level-admin-row">
                  <div className="level-admin-order">
                    <button
                      className="button ghost tiny"
                      disabled={busy || i === 0}
                      onClick={() => void move(i, -1)}
                      title="Subir"
                    >
                      ▲
                    </button>
                    <button
                      className="button ghost tiny"
                      disabled={busy || i === levels.length - 1}
                      onClick={() => void move(i, 1)}
                      title="Descer"
                    >
                      ▼
                    </button>
                  </div>

                  <input
                    className="input level-admin-label"
                    defaultValue={l.label}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== l.label) void rename(l.id, v);
                    }}
                  />

                  <span className="level-admin-quiz">
                    {l.quizTitle}
                    {l.questionCount === 0 && (
                      <span className="level-admin-warn">
                        {" "}
                        · sem perguntas (não aparece na TV)
                      </span>
                    )}
                  </span>

                  <button
                    className={`toggle small ${l.isEnabled ? "toggle-on" : "toggle-off"}`}
                    onClick={() => void toggleEnabled(l)}
                    aria-pressed={l.isEnabled}
                  >
                    <span className="toggle-knob" />
                    <span className="toggle-label">
                      {l.isEnabled ? "Ativo" : "Oculto"}
                    </span>
                  </button>

                  <button
                    className="button button-danger tiny"
                    onClick={() => void remove(l.id)}
                    title="Remover nível"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Form de criação */}
          <div className="level-admin-create">
            <input
              className="input"
              placeholder="Nome do nível (ex.: Fácil)"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              maxLength={40}
            />
            <select
              className="input"
              value={newQuizId}
              onChange={(e) => setNewQuizId(e.target.value)}
            >
              <option value="">— vincular a um quiz —</option>
              {availableQuizzes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} ({q.questionCount} perguntas)
                </option>
              ))}
            </select>
            <button
              className="button"
              disabled={busy || !newLabel.trim() || !newQuizId}
              onClick={() => void createLevel()}
            >
              + Adicionar nível
            </button>
          </div>
          {availableQuizzes.length === 0 && quizzes.length > 0 && (
            <p className="hint">
              Todos os quizzes já estão vinculados a um nível. Crie um novo quiz
              em “Gerenciar Quiz” para adicionar outro nível.
            </p>
          )}
        </>
      )}
    </>
  );
}


/**
 * Painel de gestão do SCREENSAVER (protetor de tela em vídeo).
 *
 * Configurações: liga/desliga, tempo de inatividade (segundos), modo de
 * reprodução (sequencial/aleatório) e som (mudo/ligado). Gestão de vídeos:
 * adicionar (diálogo nativo, só MP4), reordenar (▲▼) e remover.
 */
function ScreensaverPanel({ token }: { token: string }) {
  const api = window.gamehub;
  const { showError } = useError();
  const [config, setConfig] = useState<ScreensaverConfigDto | null>(null);
  const [videos, setVideos] = useState<ScreensaverVideoDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  // Campo de tempo editável localmente (aplica no blur).
  const [idleInput, setIdleInput] = useState("");

  async function load() {
    setLoading(true);
    const res = await api.adminScreensaver.get(token);
    if (res.ok) {
      setConfig(res.data.config);
      setVideos(res.data.videos);
      setIdleInput(String(res.data.config.idleSec));
    } else {
      showError(res.error);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function patch(p: ScreensaverConfigPatch) {
    const res = await api.adminScreensaver.setConfig(token, p);
    if (res.ok) {
      setConfig(res.data.config);
      setVideos(res.data.videos);
    } else {
      showError(res.error);
    }
  }

  async function addVideo() {
    setBusy(true);
    const res = await api.adminScreensaver.addVideo(token);
    if (res.ok) {
      if (res.data.added) await load();
      // Se cancelou o diálogo, não faz nada.
    } else {
      showError(res.error);
    }
    setBusy(false);
  }

  async function removeVideo(id: string) {
    const res = await api.adminScreensaver.removeVideo(token, id);
    if (res.ok) await load();
    else showError(res.error);
  }

  async function move(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= videos.length) return;
    const ids = videos.map((v) => v.id);
    const tmp = ids[index];
    ids[index] = ids[target];
    ids[target] = tmp;
    setBusy(true);
    const res = await api.adminScreensaver.reorder(token, ids);
    if (res.ok) setVideos(res.data.videos);
    else showError(res.error);
    setBusy(false);
  }

  function applyIdle() {
    const n = parseInt(idleInput, 10);
    if (Number.isFinite(n)) void patch({ idleSec: n });
  }

  return (
    <>
      <h2 className="rank-title">🖥️ Protetor de tela (stand-by)</h2>
      <p className="setting-desc" style={{ marginBottom: "0.75rem" }}>
        Quando a tela fica sem interação pelo tempo definido, os vídeos rodam em
        tela cheia. Toque duas vezes na tela para voltar ao quiz.
      </p>


      {loading || !config ? (
        <p className="hint">Carregando…</p>
      ) : (
        <>
          {/* Liga/desliga */}
          <div className="setting-row">
            <div>
              <div className="setting-name">Ativar protetor de tela</div>
              <div className="setting-desc">
                Liga o modo stand-by com vídeos após inatividade.
              </div>
            </div>
            <button
              className={`toggle ${config.enabled ? "toggle-on" : "toggle-off"}`}
              onClick={() => void patch({ enabled: !config.enabled })}
              aria-pressed={config.enabled}
            >
              <span className="toggle-knob" />
              <span className="toggle-label">
                {config.enabled ? "Ligado" : "Desligado"}
              </span>
            </button>
          </div>

          {/* Tempo de inatividade */}
          <div className="setting-row">
            <div>
              <div className="setting-name">Tempo de inatividade</div>
              <div className="setting-desc">
                Segundos sem toque até o protetor ligar (mín. 5, máx. 3600).
              </div>
            </div>
            <div className="ss-idle">
              <input
                className="input ss-idle-input"
                type="number"
                min={5}
                max={3600}
                value={idleInput}
                onChange={(e) => setIdleInput(e.target.value)}
                onBlur={applyIdle}
              />
              <span className="setting-desc">s</span>
            </div>
          </div>

          {/* Modo de reprodução */}
          <div className="setting-row">
            <div>
              <div className="setting-name">Modo de reprodução</div>
              <div className="setting-desc">
                Sequencial toca na ordem; aleatório sorteia a cada troca.
              </div>
            </div>
            <button
              className={`toggle ${config.mode === "random" ? "toggle-on" : "toggle-off"}`}
              onClick={() =>
                void patch({
                  mode: config.mode === "random" ? "sequential" : "random",
                })
              }
              aria-pressed={config.mode === "random"}
            >
              <span className="toggle-knob" />
              <span className="toggle-label">
                {config.mode === "random" ? "Aleatório" : "Sequencial"}
              </span>
            </button>
          </div>

          {/* Som */}
          <div className="setting-row">
            <div>
              <div className="setting-name">Som dos vídeos</div>
              <div className="setting-desc">
                Com som pode ser bloqueado por autoplay; mudo é mais seguro.
              </div>
            </div>
            <button
              className={`toggle ${!config.muted ? "toggle-on" : "toggle-off"}`}
              onClick={() => void patch({ muted: !config.muted })}
              aria-pressed={!config.muted}
            >
              <span className="toggle-knob" />
              <span className="toggle-label">
                {config.muted ? "Mudo" : "Com som"}
              </span>
            </button>
          </div>

          {/* Lista de vídeos */}
          <div className="setting-name" style={{ margin: "1rem 0 0.5rem" }}>
            Vídeos ({videos.length})
          </div>
          {videos.length === 0 ? (
            <p className="hint">
              Nenhum vídeo ainda. Adicione um arquivo MP4 abaixo.
            </p>
          ) : (
            <ul className="level-admin-list">
              {videos.map((v, i) => (
                <li key={v.id} className="level-admin-row">
                  <div className="level-admin-order">
                    <button
                      className="button ghost tiny"
                      disabled={busy || i === 0}
                      onClick={() => void move(i, -1)}
                      title="Subir"
                    >
                      ▲
                    </button>
                    <button
                      className="button ghost tiny"
                      disabled={busy || i === videos.length - 1}
                      onClick={() => void move(i, 1)}
                      title="Descer"
                    >
                      ▼
                    </button>
                  </div>
                  <span className="level-admin-quiz" style={{ flex: 1 }}>
                    {v.label}
                  </span>
                  <button
                    className="button button-danger tiny"
                    onClick={() => void removeVideo(v.id)}
                    title="Remover vídeo"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button
            className="button"
            disabled={busy}
            onClick={() => void addVideo()}
            style={{ marginTop: "0.5rem" }}
          >
            {busy ? "Processando…" : "+ Adicionar vídeo (MP4)"}
          </button>
        </>
      )}
    </>
  );
}