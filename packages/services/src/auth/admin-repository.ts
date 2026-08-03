/**
 * Contrato de persistência de administradores.
 *
 * O AuthService depende desta interface, não do Prisma. O AdminUser guarda o
 * hash Argon2id da senha (nunca a senha em claro).
 */

export interface AdminRecord {
  id: string;
  username: string;
  passwordHash: string;
  createdAt: Date;
  lastLoginAt: Date | null;
}

export interface CreateAdminInput {
  username: string;
  passwordHash: string;
}

export interface AdminRepository {
  /** Cria um admin. Deve rejeitar username duplicado (unique no banco). */
  createAdmin(input: CreateAdminInput): Promise<AdminRecord>;

  /** Busca por username normalizado, ou null. */
  findByUsername(username: string): Promise<AdminRecord | null>;

  /** Busca por id, ou null. */
  findById(id: string): Promise<AdminRecord | null>;

  /** Atualiza o instante do último login. */
  touchLastLogin(id: string, at: Date): Promise<void>;

  /** Conta quantos admins existem (para saber se é o primeiro setup). */
  count(): Promise<number>;
}