import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";
import { nowInIst } from "@/utils/timezone";

export type ReferencePrefix = "ZA-BK" | "ZA-PU" | "ZA-RO" | "ZA-CR";

/**
 * Atomically increments the daily sequence counter in PostgreSQL `reference_sequences`
 * and formats a unique reference like `ZA-BK-20261209-0001`.
 */
export async function generateUniqueReference(
  prefix: ReferencePrefix,
  tx: PrismaTransactionClient | typeof prisma,
  now: Date = new Date(),
): Promise<string> {
  const datePart = nowInIst(now).toFormat("yyyyLLdd");
  const sequenceKey = `${prefix}-${datePart}`;

  const rows = await tx.$queryRaw<Array<{ last_value: number }>>`
    INSERT INTO reference_sequences (prefix, last_value, updated_at)
    VALUES (${sequenceKey}, 1, NOW())
    ON CONFLICT (prefix)
    DO UPDATE SET
      last_value = reference_sequences.last_value + 1,
      updated_at = NOW()
    RETURNING last_value
  `;

  const seqNumber = rows[0]?.last_value ?? 1;
  const padded = String(seqNumber).padStart(4, "0");
  return `${sequenceKey}-${padded}`;
}
