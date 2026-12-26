import { Pool } from "pg";
import { getEnv } from "@/config/env";

const globalForPg = globalThis as unknown as {
  __zetaBackendPgPool?: Pool;
};

export function getPgPool(): Pool {
  if (!globalForPg.__zetaBackendPgPool) {
    const databaseUrl = getEnv().DATABASE_URL;
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required to initialize PostgreSQL pool.");
    }
    globalForPg.__zetaBackendPgPool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
    });
  }
  return globalForPg.__zetaBackendPgPool;
}
