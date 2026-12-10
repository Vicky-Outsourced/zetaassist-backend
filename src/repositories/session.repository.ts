import type { Customer, CustomerSession } from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

export type SessionWithCustomer = CustomerSession & { customer: Customer };

export class SessionRepository {
  async createSession(
    data: {
      customerId: string;
      refreshTokenHash: string;
      expiresAt: Date;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<CustomerSession> {
    return tx.customerSession.create({
      data: {
        customerId: data.customerId,
        refreshTokenHash: data.refreshTokenHash,
        expiresAt: data.expiresAt,
      },
    });
  }

  async findByRefreshTokenHash(
    refreshTokenHash: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<SessionWithCustomer | null> {
    return tx.customerSession.findUnique({
      where: { refreshTokenHash },
      include: { customer: true },
    });
  }

  async findActiveSessionByIdAndCustomer(
    sessionId: string,
    customerId: string,
    now: Date,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<SessionWithCustomer | null> {
    return tx.customerSession.findFirst({
      where: {
        id: sessionId,
        customerId,
        revokedAt: null,
        expiresAt: { gt: now },
        customer: {
          deletedAt: null,
        },
      },
      include: { customer: true },
    });
  }

  async revokeSessionById(
    sessionId: string,
    revokedAt: Date,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<number> {
    const result = await tx.customerSession.updateMany({
      where: {
        id: sessionId,
        revokedAt: null,
      },
      data: { revokedAt },
    });
    return result.count;
  }

  async revokeAllActiveSessionsForCustomer(
    customerId: string,
    revokedAt: Date,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<number> {
    const result = await tx.customerSession.updateMany({
      where: {
        customerId,
        revokedAt: null,
      },
      data: { revokedAt },
    });
    return result.count;
  }
}

export const sessionRepository = new SessionRepository();
