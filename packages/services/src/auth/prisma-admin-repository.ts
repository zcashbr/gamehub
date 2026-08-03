/**
 * Implementação Prisma do AdminRepository.
 */

import type { PrismaClient } from "@gamehub/data";
import type {
  AdminRepository,
  AdminRecord,
  CreateAdminInput,
} from "./admin-repository.js";

export class PrismaAdminRepository implements AdminRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createAdmin(input: CreateAdminInput): Promise<AdminRecord> {
    const admin = await this.prisma.adminUser.create({
      data: {
        username: input.username,
        passwordHash: input.passwordHash,
      },
    });
    return this.toRecord(admin);
  }

  async findByUsername(username: string): Promise<AdminRecord | null> {
    const admin = await this.prisma.adminUser.findUnique({
      where: { username },
    });
    return admin ? this.toRecord(admin) : null;
  }

  async findById(id: string): Promise<AdminRecord | null> {
    const admin = await this.prisma.adminUser.findUnique({ where: { id } });
    return admin ? this.toRecord(admin) : null;
  }

  async touchLastLogin(id: string, at: Date): Promise<void> {
    await this.prisma.adminUser.update({
      where: { id },
      data: { lastLoginAt: at },
    });
  }

  async count(): Promise<number> {
    return this.prisma.adminUser.count();
  }

  private toRecord(row: {
    id: string;
    username: string;
    passwordHash: string;
    createdAt: Date;
    lastLoginAt: Date | null;
  }): AdminRecord {
    return {
      id: row.id,
      username: row.username,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt,
      lastLoginAt: row.lastLoginAt,
    };
  }
}