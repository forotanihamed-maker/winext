import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createPool } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import { createApi } from "../src/server.ts";

test("repeatable migrations and database-backed health", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to a dedicated test database");
  const pool = createPool(process.env.TEST_DATABASE_URL);
  let closed = false;
  t.after(() => closed ? undefined : pool.end());
  await Promise.all([migrate(pool), migrate(pool)]);
  const { rows } = await pool.query(
    "SELECT to_regnamespace('winext')::text AS schema, count(*)::int AS entries FROM public.winext_migrations WHERE name = $1",
    ["001_initial.sql"],
  );
  assert.deepEqual(rows[0], { schema: "winext", entries: 1 });
  const server = createApi(pool).listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");
  const endpoint = "http://127.0.0.1:" + server.address().port + "/health";
  const response = await fetch(endpoint);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", database: "connected" });
  await pool.end();
  closed = true;
  assert.equal((await fetch(endpoint)).status, 503);
});
