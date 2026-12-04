import { readdir, readFile } from "node:fs/promises";
import type { Pool } from "pg";

const directory = new URL("../migrations/", import.meta.url);

export async function migrate(pool: Pool) {
  const files = (await readdir(directory)).filter(name => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)).sort();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize startup across API instances before creating the migration ledger.
    await client.query("SELECT pg_advisory_xact_lock(60493822)");
    await client.query(`CREATE TABLE IF NOT EXISTS public.winext_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query<{ name: string }>("SELECT name FROM public.winext_migrations");
    const applied = new Set(rows.map(row => row.name));
    for (const name of files) {
      if (applied.has(name)) continue;
      await client.query(await readFile(new URL(name, directory), "utf8"));
      await client.query("INSERT INTO public.winext_migrations (name) VALUES ($1)", [name]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
