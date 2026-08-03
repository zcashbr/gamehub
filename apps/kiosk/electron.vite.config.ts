import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, "src/main/index.ts") },
        // Módulos nativos e pacotes com binários NÃO podem ser bundled — o
        // Prisma carrega um engine nativo e o argon2 é addon nativo. Deixá-los
        // externos faz o main os carregar de node_modules em runtime.
        external: [
          "@prisma/client",
          ".prisma/client",
          "@gamehub/data",
          "@gamehub/services",
          "@gamehub/domain",
          "argon2",
        ],
      },
      outDir: "out/main",
    },
  },
  preload: {
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, "src/preload/index.ts") },
        output: {
          // Preload em sandbox precisa ser CommonJS. Como o pacote é
          // "type": "module", usamos extensão .cjs para forçar CJS de forma
          // inequívoca, independentemente do type do package.json.
          format: "cjs",
          entryFileNames: "index.cjs",
        },
      },
      outDir: "out/preload",
    },
  },
  renderer: {
    root: "src/renderer",
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, "src/renderer/index.html") },
      },
      outDir: "out/renderer",
    },
    plugins: [react()],
  },
});