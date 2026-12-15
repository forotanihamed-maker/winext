import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createPool } from "../src/db.ts";
import { createApi } from "../src/server.ts";
import { migrate } from "../src/migrate.ts";

test("paired audience, inbox receipts and energy are private to the right accounts and retry-safe", async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const pool = createPool(process.env.TEST_DATABASE_URL);
  const users = Array.from({ length: 3 }, () => randomUUID()),
    rooms = [randomUUID(), randomUUID()],
    comment = randomUUID();
  await migrate(pool);
  t.after(async () => {
    try {
      await pool.query("DELETE FROM winext.duels WHERE id=ANY($1::uuid[])", [rooms]);
      await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])", [users]);
    } finally {
      await pool.end();
    }
  });
  await pool.query(
    "INSERT INTO winext.users(id,display_name) SELECT id,'ورزشکار' FROM unnest($1::uuid[]) AS u(id)",
    [users]
  );
  const api = createApi(pool, async (req) => users[Number(req.headers["test-actor"])] ?? null).listen(
    0,
    "127.0.0.1"
  );
  await once(api, "listening");
  t.after(() => new Promise((resolve) => api.close(resolve)));
  const call = (path, actor, method = "GET", body) =>
    fetch("http://127.0.0.1:" + api.address().port + path, {
      method,
      headers: { "test-actor": String(actor), "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  for (const [i, id] of rooms.entries()) {
    const path = "/duels/" + id,
      aud = path + "/audience";
    assert.equal(
      (await call(path, 0, "PUT", { exercise: "plank", roundCount: 2, roundSeconds: 60, listed: i === 0 }))
        .status,
      200
    );
    assert.equal((await call(aud, 2)).status, 404);
    assert.equal((await call(path + "/accept", 1, "POST")).status, 200);
    const participant = await (await call(aud, 0)).json();
    assert.equal(participant.seat, "host");
    assert.deepEqual(participant.comments, []);
    assert.equal((await call(aud, 2)).status, i === 0 ? 200 : 404);
    assert.equal((await call(aud, 9)).status, 401);
    if (i === 1) {
      assert.equal((await call(aud + "/prediction", 2, "PUT", { choice: "guest" })).status, 404);
      continue;
    }
    assert.equal((await call(aud + "/prediction", 2, "PUT", { choice: "host" })).status, 200);
    assert.equal((await call(aud + "/prediction", 2, "PUT", { choice: "other" })).status, 400);
    const write = () => call(aud + "/comments/" + comment, 2, "PUT", { text: "موفق باشید" });
    const messages = await Promise.all([write(), write()]);
    assert.deepEqual(
      messages.map((x) => x.status),
      [200, 200]
    );
    const read = await (await call(aud, 2)).json();
    assert.equal(read.prediction, "host");
    assert.equal(read.comments.length, 1);
    assert.equal((await call(aud + "/comments/" + comment, 1, "PUT", { text: "دیگر" })).status, 409);
    assert.ok((await (await call("/duels", 2)).json()).paired.some((row) => row.id === id));
  }
  const inbox = async (n) => (await (await call("/me/inbox", n)).json()).items;
  assert.equal((await inbox(0)).filter((x) => x.kind === "duel_paired").length, 2);
  const send = () => call("/me/inbox/energy", 2, "POST", { recipient: users[0] });
  assert.deepEqual(
    (await Promise.all([send(), send()])).map((r) => r.status),
    [200, 200]
  );
  const energy = (await inbox(0)).filter((x) => x.kind === "energy");
  assert.equal(energy.length, 1);
  assert.equal(energy[0].seen, false);
  await call("/me/inbox/read", 2, "POST", { ids: [energy[0].id] });
  assert.equal((await inbox(0)).find((x) => x.id === energy[0].id).seen, false);
  await call("/me/inbox/read", 0, "POST", { ids: [energy[0].id] });
  assert.equal((await inbox(0)).find((x) => x.id === energy[0].id).seen, true);
  assert.deepEqual(await inbox(1), []);
  assert.equal((await call("/me/inbox", 9)).status, 401);
});
