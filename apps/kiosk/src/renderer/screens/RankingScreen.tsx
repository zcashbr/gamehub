import { useEffect, useMemo, useState } from "react";
import { VirtualKeyboard } from "../components/VirtualKeyboard.js";

interface RankingScreenProps {
  onBack: () => void;
  /**
   * Quando o ranking é separado por nível, abre já na aba do quiz informado
   * (o nível que o jogador acabou de jogar). Se ausente ou não bater com
   * nenhuma aba, abre na primeira aba.
   */
  initialQuizId?: string | null;
}

/**
 * Formata a duração em segundos com precisão de milissegundos (ex.: 56.032s).
 * O desempate do ranking é por ms; mostrar os ms deixa isso visível.
 */
function formatMs(durationMs: number): string {
  return `${(durationMs / 1000).toFixed(3)}s`;
}

/**
 * Página dedicada do Ranking. Lista com rolagem (a partir de ~15 linhas, via
 * CSS), busca por nome revelada ao clicar na lupa (campo escondido por padrão),
 * e botões Atualizar / Voltar. O tempo é exibido com milissegundos, pois é o
 * critério de desempate.
 */
export function RankingScreen({ onBack, initialQuizId }: RankingScreenProps) {
  const api = window.gamehub;
  const [ranking, setRanking] = useState<RankingEntryDto[]>([]);
  const [loading, setLoading] = useState(true);
  // Abas por nível (vazio = ranking único). activeQuizId = aba selecionada.
  const [tabs, setTabs] = useState<RankingLevelTabDto[]>([]);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(
    initialQuizId ?? null,
  );
  // Busca: escondida por padrão; a lupa revela o campo.
  const [searchOpen, setSearchOpen] = useState(false);
  // Teclado virtual: aberto junto com a busca; OK fecha o teclado mas mantém o
  // campo/filtro; tocar no campo reabre o teclado.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [query, setQuery] = useState("");

  async function refresh(quizId: string | null) {
    setLoading(true);
    const res = await api.getRanking("quiz", quizId);
    if (res.ok) setRanking(res.data);
    setLoading(false);
  }

  // Ao montar: carrega a config do ranking (separação por nível + abas) e
  // decide a aba inicial. Depois busca o ranking dessa aba.
  useEffect(() => {
    void (async () => {
      const cfg = await api.getRankingConfig();
      let firstQuiz: string | null = null;
      if (cfg.ok && cfg.data.splitByLevel && cfg.data.tabs.length > 0) {
        setTabs(cfg.data.tabs);
        // aba inicial: a do quiz jogado, se existir; senão a primeira.
        const match = cfg.data.tabs.find((t) => t.quizId === initialQuizId);
        firstQuiz = match ? match.quizId : cfg.data.tabs[0].quizId;
        setActiveQuizId(firstQuiz);
      } else {
        setTabs([]);
        setActiveQuizId(null);
      }
      await refresh(firstQuiz);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Troca de aba: atualiza o quiz ativo e recarrega.
  function selectTab(quizId: string) {
    setActiveQuizId(quizId);
    setQuery("");
    void refresh(quizId);
  }

  // Filtra por nome (mantém a posição ORIGINAL no ranking, mesmo filtrado).
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const withPos = ranking.map((r, i) => ({ entry: r, position: i + 1 }));
    if (!q) return withPos;
    return withPos.filter((x) =>
      x.entry.playerName.toLowerCase().includes(q),
    );
  }, [ranking, query]);

  // Fecha a busca por completo e limpa o filtro (lupa quando já aberta).
  function closeSearch() {
    setSearchOpen(false);
    setKeyboardOpen(false);
    setQuery("");
  }

  return (
    <div className={`app app-rank ${keyboardOpen ? "app-with-kb" : ""}`}>
      <div className="card card-rank">
        <div className="rank-head">
          <h1 className="title-sm">🏆 Ranking</h1>
          <button
            className="icon-btn"
            aria-label="Pesquisar"
            onClick={() => {
              if (searchOpen) {
                closeSearch();
              } else {
                setSearchOpen(true);
                setKeyboardOpen(true);
              }
            }}
          >
            🔍
          </button>
        </div>

        {tabs.length > 0 && (
          <div className="rank-tabs" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.levelId}
                role="tab"
                aria-selected={t.quizId === activeQuizId}
                className={`rank-tab ${t.quizId === activeQuizId ? "rank-tab-active" : ""}`}
                onClick={() => selectTab(t.quizId)}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* Campo de busca: escondido por padrão, revelado pela lupa.
            readOnly porque a digitação vem do teclado virtual (touch).
            Tocar no campo reabre o teclado se ele foi fechado com OK. */}
        {searchOpen && (
          <input
            className={`input rank-search ${keyboardOpen ? "input-active" : ""}`}
            placeholder="Buscar por nome…"
            value={query}
            readOnly
            onClick={() => setKeyboardOpen(true)}
          />
        )}

        {loading ? (
          <p className="hint">Carregando…</p>
        ) : ranking.length === 0 ? (
          <p className="hint">Seja o primeiro a jogar!</p>
        ) : filtered.length === 0 ? (
          <p className="hint">Nenhum jogador encontrado.</p>
        ) : (
          <ol className="rank-list rank-list-scroll">
            {filtered.map(({ entry: r, position }) => (
              <li key={r.runId} className="rank-row">
                <span className="rank-pos">{position}</span>
                <span className="rank-name">{r.playerName}</span>
                <span className="rank-pts">{r.points} pts</span>
                <span className="rank-time">{formatMs(r.durationMs)}</span>
              </li>
            ))}
          </ol>
        )}

        <div className="btn-row">
          <button className="button ghost" onClick={onBack}>
            ← Voltar
          </button>
          <button className="button" onClick={() => void refresh(activeQuizId)}>
            Atualizar
          </button>
        </div>
      </div>

      {keyboardOpen && (
        <VirtualKeyboard
          value={query}
          onChange={setQuery}
          maxLength={60}
          onEnter={() => setKeyboardOpen(false)}
          onClose={() => setKeyboardOpen(false)}
        />
      )}
    </div>
  );
}