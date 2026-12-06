import { Pool, type PoolConfig } from "pg";

export function createPool(connectionString = process.env.DATABASE_URL, options: Pick<PoolConfig, "max" | "connectionTimeoutMillis"> = {}) {
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 2500, statement_timeout: 5000, ...options });
  pool.on("error", () => console.error("Idle PostgreSQL connection lost"));
  return pool;
}
