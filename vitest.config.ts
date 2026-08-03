import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Roda apenas os testes em src/ (TypeScript), nunca os compilados em dist/.
    // Sem isto, cada teste roda duas vezes (uma no .ts, outra no .js buildado).
    include: ["packages/**/src/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
    // Os testes de integração compartilham o MESMO dev.db. Se os arquivos de
    // teste rodassem em paralelo (padrão do Vitest), o beforeEach de um
    // arquivo (que limpa as tabelas) apagaria dados que outro arquivo acabou
    // de criar, causando violações de foreign key intermitentes.
    // fileParallelism:false serializa os arquivos, dando isolamento real.
    fileParallelism: false,
  },
});