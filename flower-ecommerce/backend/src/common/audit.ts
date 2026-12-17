import type { Prisma, PrismaClient } from "@prisma/client";
import type { Request } from "express";

type DbClient = PrismaClient | Prisma.TransactionClient;

export interface AuditEntryInput {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export function auditContextFromRequest(req: Request) {
  return {
    actorId: req.user?.id ?? null,
    ipAddress: req.ip?.slice(0, 64) ?? null,
    userAgent: req.header("user-agent")?.slice(0, 255) ?? null,
  };
}

export async function recordAuditLog(db: DbClient, entry: AuditEntryInput) {
  await db.auditLog.create({
    data: {
      actorId: entry.actorId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      ...(entry.metadata !== undefined ? { metadata: entry.metadata } : {}),
      ipAddress: entry.ipAddress ?? null,
      userAgent: entry.userAgent ?? null,
    },
  });
}
