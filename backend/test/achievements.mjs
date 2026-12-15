import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createPool } from "../src/db.ts";
import { createApi } from "../src/server.ts";
import { migrate } from "../src/migrate.ts";

test("companions, private souvenirs, reviewed personal and shared records", async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const pool = createPool(process.env.TEST_DATABASE_URL);
  const users = Array.from({ length: 5 }, () => randomUUID());
  await migrate(pool);
  t.after(async () => {
    try {
      await pool.query("DELETE FROM winext.companion_sessions WHERE host_id=ANY($1::uuid[])", [users]);
      await pool.query("DELETE FROM winext.sport_records WHERE user_id=ANY($1::uuid[])", [users]);
      await pool.query("DELETE FROM winext.media_assets WHERE owner_id=ANY($1::uuid[])", [users]);
      await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])", [users]);
    } finally {
      await pool.end();
    }
  });
  await pool.query(
    "INSERT INTO winext.users(id,display_name) SELECT id,'همنورد' FROM unnest($1::uuid[]) AS u(id)",
    [users]
  );
  await pool.query("UPDATE winext.users SET role='content_admin' WHERE id=$1", [users[4]]);
  const api = createApi(pool, async (req) => users[Number(req.headers["test-actor"])] ?? null).listen(
    0,
    "127.0.0.1"
  );
  await once(api, "listening");
  t.after(() => new Promise((resolve) => api.close(resolve)));
  async function call(path, actor, method = "GET", body, status = 200) {
    const response = await fetch("http://127.0.0.1:" + api.address().port + path, {
      method,
      headers: { "test-actor": String(actor), "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, path + " responded " + response.status + " " + JSON.stringify(data));
    return data;
  }
  const put = (path, user, data, code) => call(path, user, "PUT", data, code);
  const media = async (user, photo = false) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO winext.media_assets(id,owner_id,purpose,content_type,byte_size,sha256,ready_at,duration_ms)
      VALUES($1,$2,$3,$4,123,repeat('a',64),now(),$5)`,
      [
        id,
        users[user],
        photo ? "performance_photo" : "exercise_report",
        photo ? "image/jpeg" : "video/mp4",
        photo ? null : 60000,
      ]
    );
    return id;
  };
  const id = randomUUID(),
    url = "/companions/" + id;
  await call("/records", 55, "GET", undefined, 401);
  await put(url, 0, { activity: "bad" }, 400);
  await put(url, 0, { activity: "mind" });
  await put(url, 0, { activity: "mind" });
  await put(url, 1, { activity: "mind" }, 409);
  await put(url + "/accept", 0, undefined, 409);
  const photo = await media(0, true);
  await put(url + "/photo", 0, { mediaId: photo }, 404);
  const responses = await Promise.all(
    [1, 2].map((n) =>
      fetch("http://127.0.0.1:" + api.address().port + url + "/accept", {
        method: "PUT",
        headers: { "test-actor": String(n) },
      })
    )
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  const guest = responses[0].ok ? 1 : 2;
  const other = guest === 1 ? 2 : 1;
  assert.equal((await put(url + "/accept", guest)).paired, true);
  await call(url, other, "GET", undefined, 404);
  await put(url + "/photo", guest, { mediaId: photo }, 404);
  assert.equal((await put(url + "/photo", 0, { mediaId: photo })).photoId, photo);
  assert.equal((await call(url, guest)).photoId, null);
  assert.equal((await call("/companions", guest)).paired, true);
  assert.equal(await call("/companions", other), null);
  await call("/media/" + photo, guest, "GET", undefined, 404);
  const expired = randomUUID();
  await put("/companions/" + expired, 0, { activity: "sport" });
  await pool.query("UPDATE winext.companion_sessions SET created_at=now()-interval '25 hours' WHERE id=$1", [
    expired,
  ]);
  await put("/companions/" + expired + "/accept", guest, undefined, 409);
  const video = await media(0);
  const record = { event: "squat", value: 135, iran: true, region: "تهران" };
  const submit = "/records/" + video;
  await call("/media/" + video, 4, "GET", undefined, 404);
  await put(submit, guest, record, 409);
  await put("/records/" + photo, 0, record, 409);
  await put(submit, 0, { ...record, value: 1.5 }, 400);
  await put(submit, 0, record);
  await put(submit, 0, record);
  await put(submit, 0, { ...record, value: 150 }, 409);
  const board = (scope) => call("/records?event=squat&scope=" + scope, 0);
  assert.equal((await board("mine")).items.length, 1);
  assert.equal((await board("world")).own, null);
  await call("/media/" + video, 4);
  await call("/media/" + video, guest, "GET", undefined, 404);
  await put(submit + "/review", 0, { approved: true }, 403);
  await call("/records?scope=review", guest, "GET", undefined, 403);
  assert.ok((await call("/records?scope=review", 4)).items.some((item) => item.id === video));
  await put(submit + "/review", 4, { approved: true });
  await put(submit + "/review", 4, { approved: true });
  await put(submit + "/review", 4, { approved: false }, 409);
  await call("/media/" + video, 4, "GET", undefined, 404);
  for (const [actor, value, approved] of [
    [0, 100, true],
    [guest, 180, true],
    [other, 165, true],
    [3, 200, false],
  ]) {
    const path = "/records/" + (await media(actor));
    await put(path, actor, { event: "squat", iran: actor === 0, value });
    await put(path + "/review", 4, { approved });
  }
  assert.deepEqual(
    (await board("friends")).items.map((x) => x.value),
    [180, 135]
  );
  const world = await board("world");
  assert.deepEqual(
    world.items.map((x) => x.value),
    [180, 165, 135]
  );
  assert.ok(world.items.every((row) => !("id" in row)));
  assert.equal(world.own.rank, 3);
  assert.equal((await board("mine")).own.rank, 3);
  assert.equal((await board("iran")).own.region, "تهران");
  assert.equal((await board("iran")).own.rank, 1);
  assert.equal((await call("/records?event=run&scope=friends", 0)).items.length, 0);
  await call("/records?scope=other", 0, "GET", undefined, 400);
});
