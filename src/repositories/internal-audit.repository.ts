import { type Prisma } from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

export class InternalAuditRepository {
  async record(
    data: {
      actor: string;
      action: string;
      targetType: string;
      targetId: string;
      metadata: Prisma.InputJsonValue;
    },
    tx: PrismaTransactionClient = prisma,
  ) {
    return tx.internalAuditLog.create({
      data: {
        actor: data.actor,
        action: data.action,
        targetType: data.targetType,
        targetId: data.targetId,
        metadata: data.metadata,
      },
    });
  }
}

export const internalAuditRepository = new InternalAuditRepository();
