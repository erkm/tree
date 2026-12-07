import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { pgPool?: Pool };

function pool(): Pool {
  // Reuse the pool across hot reloads in development.
  globalForDb.pgPool ??= new Pool({
    connectionString:
      process.env.DATABASE_URL ?? "postgres://tree:tree@localhost:5432/tree",
  });
  return globalForDb.pgPool;
}

export const db = drizzle({ client: pool(), schema });
export type Db = typeof db;

export async function closeDb(): Promise<void> {
  await globalForDb.pgPool?.end();
  globalForDb.pgPool = undefined;
}
