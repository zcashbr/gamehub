/**
 * Screensaver no processo MAIN: armazenamento de arquivos e protocolo seguro.
 *
 * Dois papéis:
 *
 *  1. FsVideoStorage — implementa VideoStorage copiando o arquivo escolhido pelo
 *     admin para a pasta userData/screensaver/, com nome único e extensão .mp4.
 *
 *  2. registerScreensaverProtocol — registra o protocolo "gamehub-video://" que
 *     serve os arquivos dessa pasta ao <video> do renderer. Necessário porque a
 *     janela roda com sandbox:true e webSecurity:true — o renderer NÃO pode ler
 *     file:// do disco diretamente. O protocolo restringe o acesso à pasta de
 *     vídeos (nada de path traversal), preservando o hardening.
 *
 * Segurança do protocolo:
 *  - só serve arquivos .mp4 de dentro da pasta de vídeos;
 *  - rejeita qualquer caminho que tente escapar da pasta (../, caminhos absolutos);
 *  - o host da URL é ignorado; usamos só o nome do arquivo.
 */

import { app, protocol } from "electron";
import { join, basename, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, statSync, readFileSync } from "node:fs";
import { copyFile, unlink } from "node:fs/promises";
import type { VideoStorage } from "@gamehub/services";

const PROTOCOL = "gamehub-video";

/** Caminho absoluto da pasta de vídeos (userData/screensaver). Cria se faltar. */
export function getVideosDir(): string {
  const dir = join(app.getPath("userData"), "screensaver");
  try {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  } catch (error) {
    console.error("[screensaver] falha ao criar pasta de vídeos:", error);
  }
  return dir;
}

/** Implementação real do VideoStorage (copia/remove arquivos no disco). */
export class FsVideoStorage implements VideoStorage {
  async saveFrom(sourcePath: string): Promise<string> {
    const ext = extname(sourcePath).toLowerCase();
    if (ext !== ".mp4") {
      throw new Error("Apenas arquivos MP4 são aceitos.");
    }
    const dir = getVideosDir();
    // Nome único para evitar colisão e não expor o nome original no disco.
    const fileName = `${randomUUID()}.mp4`;
    const dest = join(dir, fileName);
    await copyFile(sourcePath, dest);
    return fileName;
  }

  async remove(fileName: string): Promise<void> {
    // Sanitiza: só o basename, nunca um caminho.
    const safe = basename(fileName);
    const dest = join(getVideosDir(), safe);
    try {
      await unlink(dest);
    } catch {
      // Silencioso: se o arquivo já não existe, tudo bem.
    }
  }
}

/**
 * Registra o esquema como privilegiado ANTES de o app ficar pronto. Isso permite
 * streaming e uso em contexto seguro. DEVE ser chamado no top-level do main,
 * antes de app.whenReady().
 */
export function registerScreensaverSchemesAsPrivileged(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: PROTOCOL,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true, // essencial para <video> com seek/streaming
        bypassCSP: false,
      },
    },
  ]);
}

/**
 * Registra o handler do protocolo. Chamar DEPOIS de app.whenReady().
 * Mapeia gamehub-video://qualquer-host/NOME.mp4 -> userData/screensaver/NOME.mp4,
 * rejeitando tentativas de escapar da pasta.
 */
export function registerScreensaverProtocol(): void {
  protocol.handle(PROTOCOL, async (request) => {
    try {
      const url = new URL(request.url);
      // Usa só o último segmento do path como nome de arquivo; ignora host.
      const raw = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
      const fileName = basename(raw); // remove qualquer componente de diretório

      // Só .mp4, e o nome não pode conter separadores após o basename.
      if (!/^[^\\/]+\.mp4$/i.test(fileName)) {
        return new Response("Not found", { status: 404 });
      }

      const dir = getVideosDir();
      const filePath = join(dir, fileName);

      // Defesa extra contra path traversal: o caminho resolvido tem que começar
      // com a pasta de vídeos.
      if (!filePath.startsWith(dir)) {
        return new Response("Forbidden", { status: 403 });
      }
      if (!existsSync(filePath)) {
        console.error("[screensaver] arquivo não encontrado:", filePath);
        return new Response("Not found", { status: 404 });
      }

      // Lê os bytes e responde com Content-Type explícito. Sem o Content-Type
      // correto, o <video> pode recusar tocar e a tela fica preta. Também
      // tratamos Range requests (o <video> pede faixas para seek/streaming):
      // devolvemos 206 Partial Content quando há header Range, senão 200 inteiro.
      const stat = statSync(filePath);
      const total = stat.size;
      const rangeHeader = request.headers.get("range");

      if (rangeHeader) {
        const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
        let start = match && match[1] ? parseInt(match[1], 10) : 0;
        let end = match && match[2] ? parseInt(match[2], 10) : total - 1;
        if (Number.isNaN(start)) start = 0;
        if (Number.isNaN(end) || end >= total) end = total - 1;
        if (start > end) start = 0;

        const chunk = readFileSync(filePath).subarray(start, end + 1);
        return new Response(chunk, {
          status: 206,
          headers: {
            "Content-Type": "video/mp4",
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Accept-Ranges": "bytes",
            "Content-Length": String(end - start + 1),
          },
        });
      }

      const data = readFileSync(filePath);
      return new Response(data, {
        status: 200,
        headers: {
          "Content-Type": "video/mp4",
          "Accept-Ranges": "bytes",
          "Content-Length": String(total),
        },
      });
    } catch (error) {
      console.error("[screensaver] erro no protocolo:", error);
      return new Response("Error", { status: 500 });
    }
  });
}

/** Monta a URL que o renderer usa no <video src>. */
export function videoUrl(fileName: string): string {
  // host fixo "local" só para formar uma URL válida; o handler ignora o host.
  return `${PROTOCOL}://local/${encodeURIComponent(fileName)}`;
}