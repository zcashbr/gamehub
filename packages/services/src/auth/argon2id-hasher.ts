/**
 * Implementação de PasswordHasher com Argon2id.
 *
 * Argon2id é resistente a ataques de GPU e side-channel — a escolha recomendada
 * para hashing de senhas, e a mesma do ZecQuiz. Os parâmetros de custo abaixo
 * são um ponto de partida razoável para um app desktop; podem ser ajustados.
 *
 * A biblioteca `argon2` é nativa (compila binário no install). Se algum dia isso
 * causar atrito no empacotamento do Electron, a alternativa é `@node-rs/argon2`
 * (bindings Rust, prebuilds), trocável sem alterar o AuthService por causa da
 * porta PasswordHasher.
 */

import argon2 from "argon2";
import type { PasswordHasher } from "./auth-service.js";

export class Argon2idHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verify(hash: string, password: string): Promise<boolean> {
    return argon2.verify(hash, password);
  }
}