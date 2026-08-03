import { useEffect, useState } from "react";
import { previewMarkdown } from "./markdown-preview.js";

interface QuizManagerScreenProps {
  token: string;
  onBack: () => void;
}

const EXAMPLE = `# Qual é a capital do Brasil?
- [x] Brasília
- [ ] Rio de Janeiro
- [ ] São Paulo

# Quanto é 2 + 2?
@time: 15
@score: 200
- [x] 4
- [ ] 22
- [ ] 5`;

/**
 * Remonta o Markdown editável a partir das perguntas salvas de um quiz.
 * É o inverso do parser: `# enunciado`, `@time`/`@score` (só quando a pergunta
 * sobrescreve o padrão), e `- [x]`/`- [ ]` por opção. O admin tem acesso ao
 * gabarito, então dá para marcar a opção correta.
 */
function questionsToMarkdown(questions: AdminQuestionDto[]): string {
  return questions
    .map((q) => {
      const lines: string[] = [`# ${q.prompt}`];
      // timeSec/points vêm null quando a pergunta usa o padrão do jogo.
      if (q.timeSec != null) lines.push(`@time: ${q.timeSec}`);
      if (q.points != null) lines.push(`@score: ${q.points}`);
      for (const o of q.options) {
        lines.push(`- [${o.isCorrect ? "x" : " "}] ${o.text}`);
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

/**
 * Tela do admin para gerenciar o quiz: cria/seleciona um quiz, escreve as
 * perguntas em Markdown com pré-visualização ao vivo, importa (valida no main),
 * configura quantas perguntas aleatórias cada partida usa, e ativa o quiz.
 * O toggle "numerar" afeta só a exibição do preview.
 */
export function QuizManagerScreen({ token, onBack }: QuizManagerScreenProps) {
  const api = window.gamehub;

  const [quizzes, setQuizzes] = useState<AdminQuizDto[]>([]);
  const [selected, setSelected] = useState<AdminQuizDto | null>(null);
  const [markdown, setMarkdown] = useState(EXAMPLE);
  const [numbered, setNumbered] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Modal de criação de quiz (substitui window.prompt, que não funciona no Electron).
  const [showCreate, setShowCreate] = useState(false);
  const [newQuizTitle, setNewQuizTitle] = useState("");
  // Rascunho do campo "perguntas por partida" (string para permitir apagar).
  const [perRunDraft, setPerRunDraft] = useState("0");

  const preview = previewMarkdown(markdown);
  const hasIssues = preview.some((q) => q.issues.length > 0);

  async function loadQuizzes(keepSelectedId?: string) {
    const res = await api.adminQuiz.list(token);
    if (res.ok) {
      setQuizzes(res.data);
      const wanted = keepSelectedId ?? selected?.id;
      const next =
        (wanted && res.data.find((q) => q.id === wanted)) ||
        (res.data.length > 0 ? res.data[0]! : null);
      setSelected(next);
    } else setError(res.error.message);
  }

  useEffect(() => {
    void loadQuizzes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sincroniza o rascunho do campo quando muda o quiz selecionado.
  useEffect(() => {
    setPerRunDraft(String(selected?.questionsPerRun ?? 0));
  }, [selected?.id, selected?.questionsPerRun]);

  async function createQuiz() {
    const title = newQuizTitle.trim();
    if (!title) return;
    setBusy(true);
    setError(null);
    const res = await api.adminQuiz.create(token, { title });
    if (res.ok) {
      await loadQuizzes(res.data.id);
      setMessage(`Quiz "${res.data.title}" criado.`);
      setShowCreate(false);
      setNewQuizTitle("");
    } else setError(res.error.message);
    setBusy(false);
  }

  async function importMarkdown() {
    if (!selected) {
      setError("Crie ou selecione um quiz primeiro.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await api.adminQuiz.importMarkdown(token, selected.id, markdown);
    if (res.ok) {
      setMessage(`${res.data.length} perguntas importadas com sucesso!`);
      // Recarrega para atualizar a contagem do banco (questionCount).
      await loadQuizzes(selected.id);
    } else {
      setError(res.error.message);
    }
    setBusy(false);
  }

  /**
   * Carrega as perguntas já salvas do quiz selecionado para o editor (e preview),
   * remontando o Markdown. Útil para revisar/editar o banco existente em vez de
   * partir do exemplo.
   */
  async function loadQuestionsIntoEditor() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await api.adminQuiz.getQuestions(token, selected.id);
    if (res.ok) {
      if (res.data.length === 0) {
        setMessage("Este quiz ainda não tem perguntas para carregar.");
      } else {
        setMarkdown(questionsToMarkdown(res.data));
        setMessage(
          `${res.data.length} perguntas carregadas no editor. Edite e importe para salvar.`,
        );
      }
    } else {
      setError(res.error.message);
    }
    setBusy(false);
  }

  /** Salva quantas perguntas cada partida sorteia (0 = todas). */
  async function savePerRun() {
    if (!selected) return;
    const max = selected.questionCount;
    const parsed = Math.floor(Number(perRunDraft));
    // Clamp: nunca negativo; nunca acima do banco. Vazio/ inválido vira 0.
    const value = Number.isFinite(parsed)
      ? Math.max(0, Math.min(parsed, max))
      : 0;
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await api.adminQuiz.updateSettings(token, selected.id, {
      questionsPerRun: value,
    });
    if (res.ok) {
      setPerRunDraft(String(value));
      setMessage(
        value === 0
          ? "Cada partida usará TODAS as perguntas do banco."
          : `Cada partida sorteará ${value} de ${max} perguntas.`,
      );
      await loadQuizzes(selected.id);
    } else {
      setError(res.error.message);
    }
    setBusy(false);
  }

  async function activate() {
    if (!selected) return;
    setBusy(true);
    const res = await api.adminQuiz.activate(token, selected.id);
    if (res.ok) {
      setMessage(`Quiz "${selected.title}" ativado.`);
      await loadQuizzes(selected.id);
    } else setError(res.error.message);
    setBusy(false);
  }

  // Descrição do efeito atual do sorteio, para o admin entender.
  const perRunEffect = (() => {
    if (!selected) return "";
    const n = selected.questionsPerRun;
    const banco = selected.questionCount;
    if (banco === 0) return "Este quiz ainda não tem perguntas.";
    if (n === 0 || n >= banco)
      return `Cada partida usa todas as ${banco} perguntas.`;
    return `Cada partida sorteia ${n} de ${banco} perguntas (aleatórias).`;
  })();

  return (
    <div className="dash">
      {showCreate && (
        <div className="modal-overlay" onClick={() => setShowCreate(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 className="title-sm">Novo quiz</h2>
            <input
              className="input"
              placeholder="Nome do quiz"
              value={newQuizTitle}
              autoFocus
              maxLength={120}
              onChange={(e) => setNewQuizTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newQuizTitle.trim()) void createQuiz();
                if (e.key === "Escape") setShowCreate(false);
              }}
            />
            <div className="btn-row">
              <button
                className="button ghost"
                onClick={() => setShowCreate(false)}
              >
                Cancelar
              </button>
              <button
                className="button"
                onClick={() => void createQuiz()}
                disabled={!newQuizTitle.trim() || busy}
              >
                Criar
              </button>
            </div>
          </div>
        </div>
      )}
      <header className="dash-header">
        <div>
          <h1 className="title-sm">📝 Gerenciar Quiz</h1>
          <p className="hint">Escreva as perguntas em Markdown e importe.</p>
        </div>
        <button className="button ghost" onClick={onBack}>
          Voltar
        </button>
      </header>

      {/* Seleção de quiz */}
      <div className="quiz-bar">
        <select
          className="input select"
          value={selected?.id ?? ""}
          onChange={(e) => {
            const q = quizzes.find((x) => x.id === e.target.value) ?? null;
            setSelected(q);
          }}
        >
          {quizzes.length === 0 && <option value="">Nenhum quiz ainda</option>}
          {quizzes.map((q) => (
            <option key={q.id} value={q.id}>
              {q.title} {q.isActive ? "★ (ativo)" : ""}
            </option>
          ))}
        </select>
        <button
          className="button"
          onClick={() => {
            setShowCreate(true);
            setNewQuizTitle("");
          }}
          disabled={busy}
        >
          + Novo quiz
        </button>
        <button
          className="button"
          onClick={() => void activate()}
          disabled={busy || !selected}
        >
          Ativar
        </button>
      </div>

      {message && <p className="ok-msg">✅ {message}</p>}
      {error && <p className="error-sm">⚠️ {error}</p>}

      {!selected && (
        <div className="guide-banner">
          👉 Comece criando um quiz: clique em <strong>“+ Novo quiz”</strong>{" "}
          acima. Depois escreva as perguntas e importe.
        </div>
      )}

      {/* Config do quiz: quantas perguntas cada partida sorteia */}
      {selected && (
        <div className="quiz-config">
          <div className="quiz-config-info">
            🎲 <strong>Perguntas por partida</strong> — banco atual:{" "}
            <strong>{selected.questionCount}</strong> perguntas.
          </div>
          <div className="quiz-config-field">
            <label htmlFor="perRun">Sortear</label>
            <input
              id="perRun"
              className="input input-num"
              type="number"
              min={0}
              max={selected.questionCount}
              step={1}
              value={perRunDraft}
              disabled={busy || selected.questionCount === 0}
              onChange={(e) => setPerRunDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void savePerRun();
              }}
            />
            <span>de {selected.questionCount} perguntas por partida</span>
            <button
              className="button"
              onClick={() => void savePerRun()}
              disabled={busy || selected.questionCount === 0}
            >
              Salvar
            </button>
          </div>
          <p className="hint">
            0 = usar todas. {perRunEffect}
          </p>
        </div>
      )}

      {/* Editor + preview lado a lado */}
      <div className="editor-grid">
        <div className="editor-col">
          <div className="col-head">
            <span>Markdown</span>
            <span className="col-head-actions">
              {selected && selected.questionCount > 0 && (
                <button
                  className="link-btn link-strong"
                  onClick={() => void loadQuestionsIntoEditor()}
                  disabled={busy}
                  type="button"
                >
                  carregar perguntas do quiz
                </button>
              )}
              <button
                className="link-btn"
                onClick={() => setMarkdown(EXAMPLE)}
                type="button"
              >
                carregar exemplo
              </button>
            </span>
          </div>
          <textarea
            className="md-editor"
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            spellCheck={false}
          />
        </div>

        <div className="editor-col">
          <div className="col-head">
            <span>Pré-visualização ({preview.length} perguntas)</span>
            <label className="numbered-toggle">
              <input
                type="checkbox"
                checked={numbered}
                onChange={(e) => setNumbered(e.target.checked)}
              />
              numerar
            </label>
          </div>
          <div className="md-preview">
            {preview.length === 0 ? (
              <p className="hint">Comece com "# Sua pergunta"</p>
            ) : (
              preview.map((q, i) => (
                <div
                  key={i}
                  className={`pv-q ${q.issues.length ? "pv-bad" : ""}`}
                >
                  <div className="pv-prompt">
                    {numbered ? `${i + 1}. ` : ""}
                    {q.prompt}
                    {(q.timeSec || q.points) && (
                      <span className="pv-meta">
                        {q.timeSec ? ` ⏱${q.timeSec}s` : ""}
                        {q.points ? ` 🏆${q.points}` : ""}
                      </span>
                    )}
                  </div>
                  {q.options.map((o, oi) => (
                    <div
                      key={oi}
                      className={`pv-opt ${o.isCorrect ? "pv-correct" : ""}`}
                    >
                      {o.isCorrect ? "✓" : "○"} {o.text}
                    </div>
                  ))}
                  {q.issues.length > 0 && (
                    <div className="pv-issue">⚠️ {q.issues.join("; ")}</div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="btn-row" style={{ marginTop: "1.5rem" }}>
        <button
          className="button"
          onClick={() => void importMarkdown()}
          disabled={busy || !selected || hasIssues || preview.length === 0}
        >
          {busy ? "Importando…" : "Importar perguntas"}
        </button>
        {!selected && (
          <span className="hint" style={{ alignSelf: "center" }}>
            Crie um quiz primeiro (botão “+ Novo quiz”).
          </span>
        )}
        {selected && hasIssues && (
          <span className="hint" style={{ alignSelf: "center" }}>
            Corrija os avisos no preview antes de importar.
          </span>
        )}
        {selected && !hasIssues && preview.length === 0 && (
          <span className="hint" style={{ alignSelf: "center" }}>
            Escreva ao menos uma pergunta.
          </span>
        )}
      </div>
    </div>
  );
}