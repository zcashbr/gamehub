/**
 * Contrato de jogo (GameModule).
 *
 * Este é o núcleo da modularidade da plataforma. O launcher e o shell Electron
 * conhecem APENAS esta interface — nunca um jogo concreto. Para adicionar um
 * novo jogo, cria-se um pacote em `packages/games/<jogo>` que exporta um objeto
 * conforme este contrato e o registra no GameRegistry. Nada no núcleo muda.
 *
 * Princípio: o núcleo depende da abstração, não das implementações.
 */

import type { ComponentType } from "react";

/**
 * Identificador estável e único de um jogo (ex.: "quiz").
 * Usado em rotas, chaves de configuração e prefixos de tabela no banco.
 * Deve ser slug em minúsculas, sem espaços.
 */
export type GameId = string;

/**
 * Props que o núcleo injeta no componente raiz de um jogo ao montá-lo.
 * O jogo recebe tudo de que precisa para rodar sem acessar o núcleo diretamente.
 */
export interface GameScreenProps {
  /** Encerra a partida atual e retorna o jogador ao launcher. */
  readonly onExit: () => void;
  /** Sinaliza atividade do jogador, adiando o idle-reset do kiosk. */
  readonly keepAlive: () => void;
  /** Configurações de runtime resolvidas pelo admin (ex.: captura de carteira). */
  readonly settings: GameRuntimeSettings;
}

/**
 * Configurações resolvidas em runtime, controladas pelo portal admin.
 * Repassadas a cada jogo no momento em que ele é montado.
 */
export interface GameRuntimeSettings {
  /** Se o campo de carteira deve ser exibido na entrada da partida. */
  readonly walletCaptureEnabled: boolean;
  /** Season de ranking ativa; partidas são atribuídas a ela. */
  readonly activeSeasonId: string | null;
}

/**
 * Metadados de exibição do jogo no launcher (a "capa" do jogo no menu da TV).
 */
export interface GameManifest {
  readonly id: GameId;
  /** Nome exibido no menu de jogos. */
  readonly title: string;
  /** Descrição curta para o card do launcher. */
  readonly description: string;
  /**
   * Ordem de exibição no launcher (menor primeiro). Jogos com a mesma ordem
   * são desempatados pelo título.
   */
  readonly order: number;
  /** Se o jogo está disponível para os jogadores. Admin pode desabilitar. */
  readonly enabled: boolean;
}

/**
 * Contrato que todo jogo deve implementar para se plugar na plataforma.
 *
 * A UI (screen) e a identidade (manifest) são obrigatórias. Os hooks de ciclo
 * de vida são opcionais — a maioria dos jogos não precisa deles, mas eles
 * existem para jogos que carregam recursos ou precisam limpar estado.
 */
export interface GameModule {
  readonly manifest: GameManifest;

  /**
   * Componente React raiz do jogo. Recebe GameScreenProps do núcleo.
   * Deve ser autocontido: renderiza suas próprias telas internas
   * (welcome → jogo → resultado) e chama onExit ao terminar.
   */
  readonly Screen: ComponentType<GameScreenProps>;

  /**
   * Hook opcional executado uma vez quando o jogo é registrado, antes de
   * qualquer partida. Use para pré-carregar recursos. Deve ser idempotente.
   */
  readonly onRegister?: () => void | Promise<void>;

  /**
   * Hook opcional executado quando o jogo é desmontado do launcher.
   * Use para liberar recursos. Não deve lançar exceções.
   */
  readonly onDispose?: () => void | Promise<void>;
}

/**
 * Type guard que valida em runtime se um objeto satisfaz o contrato mínimo
 * de GameModule. Usado pelo registry ao aceitar registros, protegendo contra
 * módulos malformados (ex.: import quebrado ou jogo incompleto).
 */
export function isGameModule(value: unknown): value is GameModule {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<GameModule>;
  const manifest = candidate.manifest;
  if (typeof manifest !== "object" || manifest === null) return false;
  const m = manifest as Partial<GameManifest>;
  return (
    typeof m.id === "string" &&
    m.id.length > 0 &&
    typeof m.title === "string" &&
    typeof m.description === "string" &&
    typeof m.order === "number" &&
    typeof m.enabled === "boolean" &&
    typeof candidate.Screen === "function"
  );
}
