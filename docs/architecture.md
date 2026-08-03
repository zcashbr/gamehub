# GameHub — Plataforma Modular de Jogos para Eventos

> Documento de arquitetura e escopo. Consolida as decisões tomadas na fase de
> concepção e serve como referência única para a implementação. Cada decisão
> abaixo está travada; mudanças exigem atualização deste documento.

**Status:** Escopo aprovado — pronto para implementação.
**Alvo de produção:** Notebook Windows (`.exe`), conectado a uma TV 55" touchscreen via HDMI/USB.
**Runtime:** Local e offline. Sem dependência de rede em tempo de execução.

---

## 1. Visão

GameHub é uma plataforma **kiosk** modular para eventos. Roda localmente num
notebook Windows, offline, e é exibida numa TV 55" com tela touchscreen (a TV é
apenas um monitor externo; nada roda nativamente nela). O primeiro jogo é o
**Quiz**, mas a arquitetura trata cada jogo como um módulo plugável: adicionar o
próximo jogo não deve exigir alterações no núcleo.

A plataforma tem duas faces:

- **Face pública (jogador):** exibida na TV touchscreen. Menu de jogos, entrada
  de partida (nome + carteira opcional), o jogo em si e o ranking.
- **Face administrativa (operador):** oculta atrás de um atalho de teclado e
  senha. Configura os jogos, trava o fullscreen, gerencia perguntas e ranking, e
  habilita/desabilita a captura de carteira.

---

## 2. Escopo

### 2.1 Requisitos funcionais

- Menu de jogos (launcher) modular, onde cada jogo se auto-registra.
- **Quiz:** o jogador insere nome e, opcionalmente, uma carteira; responde a
  perguntas cronometradas; ao final vê sua pontuação e posição no ranking.
- **Ranking por jogo:** uma linha por partida jogada, com nome, pontos e duração.
- **Portal administrativo** protegido por senha e acessível por atalho de teclado:
  - CRUD de perguntas a partir de um **modelo em Markdown com pré-visualização**;
  - trava de fullscreen / modo kiosk;
  - toggle que habilita ou desabilita o campo de carteira;
  - seleção do jogo ativo;
  - gestão de ranking (reset não-destrutivo via *seasons*);
  - export da lista de premiação (nome + carteira), com auditoria.
- **Import de perguntas por Markdown**, validado pelo domínio antes de gravar.
- **Offline-first:** nenhuma chamada de rede em runtime.

### 2.2 Não-objetivos (v1)

Sincronização em nuvem, multiplayer em rede, telemetria online e loja de jogos.
A arquitetura mantém a porta aberta para esses itens, mas eles não são
implementados agora.

---

## 3. Decisões de arquitetura

Cada decisão abaixo foi discutida e travada. A coluna "Motivo" registra o
racional para referência futura.

| Tema | Decisão | Motivo |
|---|---|---|
| Shell multiplataforma | **Electron** (Windows/`.exe`) | Alvo real é notebook Windows; Node embarcado permite Prisma + SQLite no mesmo processo, sem sidecar. Equipe em JS/TS puro. |
| Android / APK | **Fora do escopo de produção** | APK seria apenas para testes/brincadeira; se necessário, o front React roda no navegador do celular, sem empacotamento. |
| UI | **React + TypeScript + Vite + Tailwind** | Touch-first, alvos de toque grandes, iteração rápida. |
| Domínio | **TypeScript puro**, sem acoplamento a UI ou DB | Portado do projeto ZecQuiz. Testável e reutilizável entre jogos. |
| ORM / Banco | **Prisma + SQLite** com **Prisma Migrate** | Requisito do cliente; ideal para single-box offline. Migrations versionadas substituem `sync()`. |
| Criptografia em repouso | **Nenhuma no app**; BitLocker no notebook como recomendação SecOps opcional | SQLCipher foi descartado; simplifica e mantém Prisma pleno em runtime. |
| Auth admin | **Argon2id + sessão curta** | Portado do `auth-service` do ZecQuiz. |
| Markdown | **remark/unified** com pré-visualização | Modelo de perguntas editável e revisável antes de gravar. |
| Testes | **Vitest** (+ E2E de toque quando aplicável) | Mesmo stack de testes do ZecQuiz. |
| CI | **GitHub Actions** | Typecheck, testes, build do `.exe`, scan de dependências. |

### 3.1 Reuso do projeto ZecQuiz (bot de Discord)

O projeto existente já resolveu, em TypeScript, grande parte da lógica de
domínio. É reaproveitado por portabilidade (não cópia cega):

- **Separação domínio / serviços / adaptadores** — o `domain/` não conhece UI
  nem banco. É o alicerce da modularidade.
- **Validação de perguntas** — 2 a 4 opções, exatamente uma correta, limites de
  prompt, pontos e duração. Reaproveitável quase 1:1.
- **Distinção definição vs. execução** — "Quiz" (definição autorada) versus
  "partida/run" (execução). Garante que editar perguntas não altere o histórico
  do ranking.
- **Scoring idempotente e ranking com desempate estável** — adaptado para incluir
  a **duração** como critério.
- **Auth com Argon2id** — base do portal administrativo.
- **Migrations versionadas** e `.gitignore` do banco.

Descartado do ZecQuiz: toda a camada Discord (bot, comandos, embeds, worker de
deadline distribuído). O papel de "moderador no Discord" é substituído pelo
**portal admin local**; o "participante" passa a ser o **jogador na TV**.

### 3.2 Carteira Zcash

- Campo de texto **opcional**, habilitável/desabilitável pelo admin.
- **Sem validação de formato no app** — a conferência de que o endereço é
  *shielded* é feita manualmente pelo operador no momento da premiação.
- Aplica-se apenas `trim()` e um limite de tamanho sensato na entrada.
- Digitada **a cada partida** (não é identidade persistente do jogador).
- Armazenada em **texto claro**, em coluna do registro de partida.
- **Nunca exibida na TV** — o ranking público mostra apenas o nome.
- No admin, exibida **mascarada** por padrão, com "revelar" explícito.
- **Export apenas via admin**, autenticado e registrado em log de auditoria.

### 3.3 Modelo de identidade e ranking

- **Não há identidade persistente de jogador.** Cada partida é independente: o
  jogador digita nome e (opcionalmente) carteira toda vez.
- O ranking mantém **uma linha por partida jogada**.
- Ordenação do ranking: **pontos ↓, duração ↑ (mais rápido é melhor), id estável**
  para desempate determinístico.

---

## 4. Estrutura de pastas (monorepo modular)

O núcleo não conhece jogos específicos. Jogos são pacotes plugáveis que
implementam um contrato comum e se auto-registram no launcher.

```text
gamehub/
  apps/
    kiosk/                   # app Electron (processo main + renderer React)
      electron/              # main process: janela kiosk, IPC, ciclo de vida
      src/                   # renderer React: launcher, roteador, tela admin
  packages/
    core/                    # contrato de jogo, roteador, tipos compartilhados
      game-registry.ts       # interface GameModule + descoberta/registro
      kiosk/                 # fullscreen lock, atalhos de teclado, idle-reset
    domain/                  # LÓGICA PURA — portada do ZecQuiz, sem UI/DB
      quiz/                  # validação, regras, scoring do quiz
      ranking/               # ranking + seasons
      auth/                  # Argon2id + sessão admin
      errors.ts
    data/                    # Prisma: schema, migrations, repositórios
      prisma/
        schema.prisma
        migrations/
      repositories/
    services/                # orquestra domain + data (transporte-agnóstico)
      quiz-service.ts
      ranking-service.ts
      admin-service.ts
    games/
      quiz/                  # PACOTE DO JOGO QUIZ (telas + integração)
        screens/             # welcome, question, result, leaderboard
        markdown/            # parser + preview do modelo de perguntas
        game.module.ts       # implementa GameModule → auto-registro
      # <proximo-jogo>/      # entra aqui, sem tocar no core
  tools/
    seed/                    # import de perguntas markdown → banco
  docs/
    architecture.md          # este documento
    game-plugin-guide.md     # como criar um novo jogo
```

**Regra de ouro:** módulos de domínio não importam Electron, React nem Prisma.
UI e persistência chamam serviços; serviços orquestram domínio e repositórios.

---

## 5. Modelo de dados (visão)

Detalhado no `schema.prisma`; abaixo a visão conceitual.

- `admin_user` — operador do portal. Senha com Argon2id.
- `app_setting` — flags de configuração (ex.: `wallet_enabled`, jogo ativo).
- `quiz` — definição autorada (nome, idioma, duração padrão).
- `question` / `question_option` — perguntas e opções (2–4 opções, 1 correta).
- `game_run` — uma partida: nome do jogador, carteira opcional, início, fim,
  duração, status.
- `run_question` — snapshot imutável da pergunta usada na partida.
- `response` — resposta do jogador, gravada de forma idempotente.
- `run_score` — pontos e duração que alimentam o ranking.
- `ranking_season` — permite reset não-destrutivo do ranking.

---

## 6. Segurança e operação (AppSec / SecOps)

- **Hardening do Electron (obrigatório):** `contextIsolation: true`,
  `nodeIntegration: false`, comunicação renderer↔main apenas via `contextBridge`
  e canais IPC explícitos. O renderer nunca recebe acesso a `require`/Node.
- **Kiosk lockdown:** janela em `fullscreen`/`kiosk`, bloqueio de `will-navigate`
  e de novas janelas, menu e DevTools desabilitados em produção.
- **Idle-reset:** timeout de inatividade reinicia a partida e **limpa nome e
  carteira digitados**, preservando a privacidade entre jogadores.
- **Admin gate:** acesso por atalho de teclado (nunca botão visível na TV), senha
  Argon2id, sessão curta com expiração por inatividade.
- **Carteira como PII:** nunca logada, mascarada na UI, exportável apenas pelo
  admin com registro de auditoria (quem exportou e quando).
- **Integridade das perguntas:** todo import Markdown passa pela validação de
  domínio antes de gravar — nunca escreve direto do arquivo para o banco.
- **Backups WAL-safe:** usar a API de backup do SQLite ou `VACUUM INTO`; não
  copiar o arquivo vivo enquanto há escrita WAL.
- **Disco:** BitLocker recomendado no notebook para proteger o banco em repouso.
- **Supply chain:** `npm ci` com lockfile, scan de dependências no CI.

---

## 7. Roadmap

Cada fase é entregue como um Pull Request revisável de forma isolada. Migrations
e mudanças de comportamento não se misturam num rewrite único.

### Fase 0 — Fundação e baseline
Montar o monorepo com workspaces, configurar CI (typecheck, testes, build do
`.exe`, scan de dependências) e `.gitignore` do banco. Definir o contrato
`GameModule`. Validar o baseline do Electron (janela kiosk fullscreen + leitura
do SQLite via Prisma no processo main).

### Fase 1 — Núcleo kiosk + admin
Shell Electron com fullscreen travado, atalhos de teclado e idle-reset. Portal
admin: login Argon2id (portado), sessão curta, toggle `wallet_enabled`, seleção
de jogo. Schema Prisma base + primeira migration.

### Fase 2 — Domínio do Quiz (reuso do ZecQuiz)
Portar validação, scoring e ranking. Modelo de partida (`game_run`, `response`,
`run_score`). Import de perguntas por Markdown com validação de domínio e
pré-visualização no admin.

### Fase 3 — Jogo Quiz (UI touchscreen)
Telas: welcome (nome + carteira condicional) → pergunta cronometrada → resultado
→ leaderboard. Registro do quiz como `GameModule`. Ranking por pontos e duração
com desempate estável e suporte a seasons.

### Fase 4 — Hardening e empacotamento
Mascaramento e export auditado da carteira, backups WAL-safe, hardening do
Electron, scan de dependências no CI. Build assinado do `.exe`. Teste de
aceitação na TV real: I/O de toque, latência, sessão longa (a tela fica ligada
por horas — watchdog para recuperar o app se o renderer travar).

### Fase 5 — Prova de modularidade
Documentar o `game-plugin-guide.md` e criar um segundo jogo *stub* apenas para
provar que ele entra sem tocar no núcleo. Se esse passo for indolor, a
arquitetura cumpriu seu objetivo.

---

## 8. Considerações sobre a TV touchscreen

A TV é um monitor externo; o processamento é do notebook, então I/O de toque não
é gargalo. Ainda assim:

- Alvos de toque grandes (≥ 48px) e espaçados.
- Debounce em respostas rápidas para evitar toque duplo acidental.
- Teste de estresse de sessão longa: a tela permanece ligada por horas; um
  watchdog deve recuperar o app caso o renderer congele.
