import { useEffect, useState } from "react";

interface LoginScreenProps {
  onAuthenticated: (token: string, username: string) => void;
  onCancel: () => void;
}

/**
 * Tela de acesso do admin. Decide sozinha entre:
 *  - SETUP inicial (primeiro uso, nenhum admin ainda): cria usuário e senha.
 *  - LOGIN (já existe admin): pede usuário e senha.
 */
export function LoginScreen({ onAuthenticated, onCancel }: LoginScreenProps) {
  const api = window.gamehub;
  const [mode, setMode] = useState<"loading" | "setup" | "login">("loading");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await api.auth.status();
        if (res.ok) setMode(res.data.hasAdmin ? "login" : "setup");
        else {
          setError(res.error.message);
          // Mesmo com erro, sai do "Verificando..." e assume setup, para não
          // travar a tela — o usuário vê o erro e pode tentar mesmo assim.
          setMode("setup");
        }
      } catch (e) {
        setError(`Falha ao verificar: ${String(e)}`);
        setMode("setup");
      }
    })();
  }, [api]);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === "setup"
          ? await api.auth.setup(username, password)
          : await api.auth.login(username, password);
      if (res.ok) {
        onAuthenticated(res.data.token, res.data.username);
      } else {
        setError(res.error.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <div className="card card-admin">
        <h1 className="title-sm">🔐 Administrador</h1>
        {mode === "loading" ? (
          <p className="hint">Verificando…</p>
        ) : (
          <>
            <p className="subtitle-sm">
              {mode === "setup"
                ? "Primeiro acesso: crie o usuário e a senha do administrador."
                : "Entre com suas credenciais."}
            </p>

            <input
              className="input"
              placeholder="Usuário"
              value={username}
              autoFocus
              onChange={(e) => setUsername(e.target.value)}
            />
            <input
              className="input"
              type="password"
              placeholder={mode === "setup" ? "Nova senha (mín. 8)" : "Senha"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !busy) void submit();
              }}
            />

            {error && <p className="error-sm">{error}</p>}

            <div className="btn-row">
              <button className="button ghost" onClick={onCancel} disabled={busy}>
                Voltar
              </button>
              <button className="button" onClick={() => void submit()} disabled={busy}>
                {busy ? "…" : mode === "setup" ? "Criar e entrar" : "Entrar"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}