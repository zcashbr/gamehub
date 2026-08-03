# ZecQuiz (GameHub)

Jogo de **quiz kiosk** para eventos, feito para rodar **100% offline** num
notebook Windows conectado a uma **TV touchscreen**. O público joga um quiz na
tela, disputa um ranking, e há um painel de administração escondido para
cadastrar perguntas e acompanhar métricas. Prêmios podem envolver carteira
**Zcash** (campo opcional).

> Nome exibido na interface: **ZecQuiz**. Identificador interno do app e da pasta
> de dados: **GameHub** (não alterar — está ligado ao caminho do banco SQLite).

---

## Sumário

- [Principais recursos](#principais-recursos)
- [Stack](#stack)
- [Arquitetura](#arquitetura)
- [Pré-requisitos](#pré-requisitos)
- [Como rodar em desenvolvimento](#como-rodar-em-desenvolvimento)
- [Gerar o instalador (.exe)](#gerar-o-instalador-exe)
- [Modo kiosk](#modo-kiosk)
- [Dados e privacidade](#dados-e-privacidade)
- [Testes](#testes)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Licença](#licença)

---

## Principais recursos

- **Quiz jogável na TV touch**, com teclado virtual on-screen (sem teclado físico).
- **Perguntas em Markdown**: cadastre e edite o banco com pré-visualização ao vivo.
- **Sorteio por partida**: escolha quantas perguntas aleatórias cada rodada usa
  (ex.: 30 de 90).
- **Ranking** com desempate por tempo em milissegundos; página dedicada com busca.
- **Timer por pergunta** que acumula (pausa/retoma ao navegar) — não elimina, só
  registra o tempo para o desempate.
- **Segurança de prêmios**: o gabarito nunca é enviado ao front — o jogador só
  recebe "acertou/errou" depois de confirmar.
- **Painel de administração**: métricas, perguntas mais difíceis, toggle de
  captura de carteira Zcash e **reset do ranking com backup em CSV**.
- **Modo kiosk**: tela cheia travada, bloqueio de Alt+F4, saída de emergência.
- **Offline-first**: nenhum acesso à internet é necessário para operar.
- Tema visual **Zcash** (preto + dourado).

---

## Stack

- **Electron + React + TypeScript + Vite** (via `electron-vite`), CSS puro
- **Prisma + SQLite** para persistência
- **Argon2id** para o hash da senha do administrador
- **Vitest** para testes de lógica
- **electron-builder** para gerar o instalador NSIS (`.exe`)
- **Monorepo** com npm workspaces

---

## Arquitetura

O código separa lógica pura (testável) da casca Electron:

- `packages/domain` — regras puras: validação, scoring, embaralhamento
  (Fisher-Yates), parser de Markdown, status de partida, erros.
- `packages/services` — o "cérebro": `QuizService`, `RunService`, `AuthService`,
  `MetricsService`, `SettingsService`, cada um com interface + repositório
  Prisma + repositório em memória (para testes).
- `packages/data` — Prisma: `schema.prisma`, client gerado, acesso ao banco.
- `packages/core` — registro de módulos de jogo.
- `apps/kiosk` — aplicativo Electron:
  - `src/main` — processo principal (janela, banco, IPC, modo kiosk).
  - `src/preload` — ponte `window.gamehub` via contextBridge.
  - `src/renderer` — interface React (telas + componentes).
  - `src/shared/ipc-contract.ts` — contrato tipado entre main e renderer.

A comunicação main ↔ renderer usa IPC com um resultado tipado `IpcResult<T>`.

---

## Pré-requisitos

- **Node.js >= 20**
- **npm** (vem com o Node)
- **Windows** para gerar/rodar o `.exe` (o alvo do evento). O desenvolvimento da
  lógica funciona em qualquer SO, mas o empacotamento é para Windows x64.

---

## Como rodar em desenvolvimento

```bash
# 1. Instalar dependências (workspaces)
npm install

# 2. Gerar o Prisma Client
npm run db:generate

# 3. Criar/atualizar o banco de desenvolvimento
npm run db:migrate

# 4. Rodar o app em modo desenvolvimento
cd apps/kiosk
npm run dev
```

> Para desenvolver sem a tela travada, deixe `KIOSK_MODE = false` no topo de
> `apps/kiosk/src/main/index.ts`. Para o evento, use `true`.

---

## Gerar o instalador (.exe)

O script `dist` fica em `apps/kiosk` (não na raiz). A sequência segura, a partir
da **raiz** do projeto:

```bash
npm run build          # compila todos os pacotes do monorepo (tsc --build)
npm run db:generate    # garante o Prisma Client atualizado
cd apps/kiosk
npm run dist           # electron-vite build && electron-builder (NSIS)
```

Alternativa a partir da raiz: `npm run dist -w @gamehub/kiosk`.

Para um teste rápido sem gerar instalador (pasta descompactada):

```bash
cd apps/kiosk
npm run pack:dir       # gera release/win-unpacked/ com o .exe direto
```

O instalador final sai em **`apps/kiosk/release/`** (ex.: `GameHub Setup 0.1.0.exe`).

> **Ícone obrigatório:** o arquivo `apps/kiosk/build/icon.ico` precisa existir,
> senão o `dist` falha. Ele está versionado no repositório.
>
> **Antes de reempacotar**, feche qualquer instância do app aberta (senão ocorre
> "arquivo em uso" no `app.asar`).

---

## Modo kiosk

Quando `KIOSK_MODE = true`:

- Abre em tela cheia, sem moldura, sempre no topo.
- Bloqueia Alt+F4 e refoca a janela se perder o foco.
- **Saída de emergência:** pressione **Ctrl+Shift+Q três vezes**.

---

## Dados e privacidade

- O banco de produção fica em `%APPDATA%\GameHub\gamehub.db`.
- Para começar do zero (ex.: antes do evento), apague a pasta `%APPDATA%\GameHub`.
- O reset do ranking pelo painel exporta um **backup CSV** (via "Salvar como")
  antes de apagar as partidas; quizzes e perguntas são preservados.
- **Bancos de dados nunca são versionados** (o `.gitignore` cobre `*.db` etc.),
  pois podem conter nomes e carteiras de jogadores.

---

## Testes

```bash
npm test        # roda os testes de lógica (Vitest)
```

Os testes cobrem a lógica pura (scoring, embaralhamento, parser de Markdown,
status de partida, etc.) sem depender de Electron ou do banco real.

---

## Estrutura do repositório

```
gamehub/
├─ packages/
│  ├─ core/       # registro de módulos de jogo
│  ├─ domain/     # regras puras (validação, scoring, markdown, shuffle)
│  ├─ data/       # Prisma (schema, client, acesso ao banco)
│  └─ services/   # QuizService, RunService, Auth, Metrics, Settings
├─ apps/
│  └─ kiosk/      # app Electron (main, preload, renderer React)
│     └─ build/   # icon.ico (necessário para o empacotamento)
├─ package.json   # workspaces + scripts (build, test, db:*)
└─ README.md
```

---

## Licença

Uso interno / não licenciado publicamente (`UNLICENSED`). Consulte os mantenedores
do repositório antes de reutilizar.
