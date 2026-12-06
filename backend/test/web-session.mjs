import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomInt } from "node:crypto";
import test from "node:test";
import { createPool } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import { createApi } from "../src/server.ts";

test("web sign-in keeps the session out of JSON and restores a saved profile", async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const pool = createPool(process.env.TEST_DATABASE_URL);
  await migrate(pool);
  let code;
  const server = createApi(pool, undefined, {
    otpSecret: randomBytes(32).toString("hex"),
    sendCode: async (_phone, value) => {
      code = value;
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const phone = "+989" + String(randomInt(1000000000)).padStart(9, "0");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await pool.query("DELETE FROM winext.users WHERE phone=$1", [phone]);
    await pool.query("DELETE FROM winext.otp_challenges WHERE phone=$1", [
      phone,
    ]);
    await pool.end();
  });
  const url = "http://127.0.0.1:" + server.address().port;
  const headers = {
    "Content-Type": "application/json",
    "X-Winext-Client": "web",
  };
  const request = await fetch(url + "/auth/otp/request", {
    method: "POST",
    headers,
    body: JSON.stringify({ phone }),
  });
  const { challengeId } = await request.json();
  const verify = await fetch(url + "/auth/otp/verify", {
    method: "POST",
    headers,
    body: JSON.stringify({ challengeId, code }),
  });
  assert.equal(verify.status, 200);
  assert.equal((await verify.json()).token, undefined);
  const setCookie = verify.headers.get("set-cookie");
  for (const attr of ["HttpOnly", "Secure", "Path=/api", "SameSite=Strict"])
    assert.ok(setCookie.includes(attr));
  const cookie = setCookie.split(";")[0];
  assert.equal((await fetch(url + "/me", { headers: { cookie } })).status, 401);
  const auth = { ...headers, cookie };
  const avatarJpeg = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCEANLf/9k=";
  const patch = await fetch(url + "/me", {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({
      displayName: "کاربر آزمون",
      birthDate: "2001-04-04", avatarJpeg,
    }),
  });
  assert.equal(patch.status, 200);
  const profile = await (await fetch(url + "/me", { headers: auth })).json();
  assert.equal(profile.displayName, "کاربر آزمون");
  assert.equal(profile.birthDate, "2001-04-04");
  assert.equal(profile.avatarJpeg, avatarJpeg);
  const invalid = await fetch(url + "/me", {
    method: "PATCH", headers: auth, body: JSON.stringify({ avatarJpeg: "not-an-image" }),
  });
  assert.equal(invalid.status, 400);
  const updateName = await fetch(url + "/me", {
    method: "PATCH", headers: auth, body: JSON.stringify({ displayName: "WINEXT" }),
  });
  assert.equal((await updateName.json()).avatarJpeg, avatarJpeg);
});
