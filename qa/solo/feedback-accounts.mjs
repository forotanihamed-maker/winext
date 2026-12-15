import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { build, preview } from "vite";
import { mkdtemp, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createPool } from "../../backend/src/db.ts";
import { migrate } from "../../backend/src/migrate.ts";
import { sha256 } from "../../backend/src/identity.ts";
import { createApi } from "../../backend/src/server.ts";
import { transaction } from "../../backend/src/transaction.ts";
import { recordPaidPeriod } from "../../backend/src/membership.ts";

const database = new URL(process.env.TEST_DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(database.hostname), "Use a dedicated local test database");
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const pool = createPool(database.href, { connectionTimeoutMillis: 25000 });
const users = Array.from({ length: 4 }, () => ({
  id: randomUUID(),
  token: randomBytes(32).toString("base64url"),
}));
const [owner, host, spectator, guest] = users;
const room = randomUUID(),
  challenge = randomUUID();
const qaDir = await mkdtemp(join(tmpdir(), "winext-account-qa-"));
let api, site, browser;
try {
  await migrate(pool);
  for (const [i, user] of users.entries()) {
    await pool.query("INSERT INTO winext.users(id,display_name) VALUES($1,$2)", [
      user.id,
      ["مربی", "میزبان", "تهمینه", "حریف"][i],
    ]);
    await pool.query(
      "INSERT INTO winext.sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
      [sha256(user.token), user.id]
    );
  }
  await transaction(pool, (db) =>
    recordPaidPeriod(db, randomUUID(), owner.id, {
      plan: "pro",
      startsAt: new Date(Date.now() - 60000),
      endsAt: new Date(Date.now() + 86400000),
    })
  );
  api = createApi(pool).listen(0, "127.0.0.1");
  await once(api, "listening");
  const apiUrl = "http://127.0.0.1:" + api.address().port;
  const call = async (user, path, method, data) => {
    const result = await fetch(apiUrl + path, {
      method,
      headers: {
        authorization: "Bearer " + user.token,
        ...(data ? { "content-type": "application/json" } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    assert.equal(result.status, 200, method + " " + path);
    return result.json();
  };
  await call(owner, "/membership/public-challenges/" + challenge + "/reservation", "PUT");
  await pool.query("UPDATE winext.users SET role='content_admin' WHERE id=$1", [owner.id]);
  await call(owner, "/membership/public-challenges/" + challenge + "/decision", "PUT", { decision: "approved" });
  await call(host, "/duels/" + room, "PUT", { exercise: "plank", roundCount: 2, roundSeconds: 60, listed: true });
  await build({
    logLevel: "error",
    define: { "import.meta.env.VITE_DOMINO_CHALLENGE_ID": JSON.stringify(challenge) },
    build: { outDir: qaDir },
  });
  site = await preview({
    logLevel: "error",
    build: { outDir: qaDir },
    preview: {
      host: "127.0.0.1",
      port: 0,
      proxy: { "/api/": { target: apiUrl, rewrite: (path) => path.slice(4) } },
    },
  });
  const base = "http://127.0.0.1:" + site.httpServer.address().port + "/";
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }
  );
  const pageFor = async (user) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await context.addCookies([
      {
        name: "__Secure-winext_session",
        value: user.token,
        domain: "127.0.0.1",
        path: "/",
        secure: true,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await context.addInitScript(() => localStorage.setItem("winext:known-session", "1"));
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(60000);
    return page;
  };
  const page = await pageFor(spectator);
  const start = () => page.getByRole("button", { name: /بزن بریم/ });
  await page.goto(base + "?view=progress&screen=day&item=domino");
  await page.getByText("ابتدا از معرفی چالش به آن بپیوندید.").waitFor();
  await page.getByRole("link", { name: "معرفی و ورود به چالش" }).click();
  const invite = page.getByRole("button", { name: "دعوت کردن", exact: true });
  await invite.first().waitFor();
  assert.equal(await invite.count(), 3);
  assert.equal(await start().isDisabled(), true);
  await invite.first().click();
  const invitation = new URL(await page.getByLabel("لینک دعوت این چالش").inputValue());
  for (const user of [owner, host, guest]) {
    await call(user, "/membership/invitations/accept", "POST", {
      inviteCode: invitation.searchParams.get("inv"),
    });
  }
  await page.reload();
  await start().click();
  await page.getByRole("heading", { name: "ارسال تمرینات" }).waitFor();
  await page.getByRole("button", { name: "افتخارات و عملکرد" }).click();
  await page.getByRole("list", { name: "هفت روز اخیر شما" }).waitFor();
  await page.getByRole("button", {name: "بستن", exact:true}).click();
  await page.getByRole("heading", { name: "ارسال تمرینات" }).waitFor();
  await page.goto(base + "?view=progress&screen=coach&item=domino");
  await page.getByText("این بخش مختص برگزارکنندهٔ چالش است.").waitFor();
  assert.equal(await page.locator(".coach-dash").count(), 0);
  const coach = await pageFor(owner);
  await coach.goto(base + "?view=progress");
  await coach.getByRole("link", {name:"شروع چالش دومینوی موفقیت!"}).click();
  await coach.locator(".coach-dash").waitFor();
  assert.deepEqual(await coach.locator(".coach-stats dd").allTextContents(), ["—","۱","—","—"]);
  await coach.getByRole("button", {name:"بازگشت"}).click();
  await coach.locator(".ph-actions").waitFor();
  await coach.goto(base + "?view=progress&screen=day&item=domino");
  await coach.locator(".coach-dash").waitFor();
  await coach.close();
  await transaction(pool, (db) =>
    recordPaidPeriod(db, randomUUID(), host.id, {
      plan: "pro", startsAt: new Date(Date.now() - 60000), endsAt: new Date(Date.now() + 86400000),
    })
  );
  const paid = await pageFor(host);
  await paid.goto(base + "?view=progress&screen=intro&item=domino");
  await paid.getByRole("heading", { name: /اختیاری/ }).waitFor();
  assert.equal(await paid.getByRole("button", { name: "دعوت از یک دوست" }).count(), 1);
  await paid.close();
  await page.goto(base + "?view=progress&tab=duel");
  const waiting = page.locator('a.duel-preview[href$="room=' + room + '"]');
  assert.equal(await waiting.getAttribute("aria-label"), "پلانک، مشاهده و آمادگی");
  await waiting.click();
  await page.getByRole("button", { name: "پذیرفتن", exact: true }).waitFor();
  await call(host, "/me/inbox/energy", "POST", { recipient: spectator.id });
  await call(guest, "/duels/" + room + "/accept", "POST");
  await page.getByRole("button", { name: "سوابق دوئل", exact: true }).click();
  await page.getByText("سابقه‌ای برای نمایش وجود ندارد.").first().waitFor();
  await page.getByRole("button", { name: "نظرات", exact: true }).click();
  await page.getByRole("button", { name: "نزدیک به هم" }).click();
  await page.locator("button[aria-pressed=true]").filter({ hasText: "نزدیک به هم" }).waitFor();
  await page.getByRole("button", { name: "نوشتن نظر" }).click();
  await page.getByLabel("متن نظر").fill("موفق باشید");
  await page.getByRole("button", { name: "ارسال نظر" }).click();
  await page.getByRole("listitem").filter({ hasText: "موفق باشید" }).waitFor();
  await page.goto(base);
  await page.locator(".inbox-button[data-unread]").click();
  await page.getByText("میزبان برایت انرژی فرستاد.").waitFor();
  await page.getByRole("button", { name: "بازگشت", exact: true }).click();
  await page.locator(".inbox-button[data-unread]").waitFor({ state: "detached" });
  console.log(
    "PASS real account sessions, challenge access and invitations, storefront-to-room transition, spectator actions and read receipts."
  );
} finally {
  await browser?.close();
  if (site) await new Promise((resolve) => site.httpServer.close(resolve));
  if (api) await new Promise((resolve) => api.close(resolve));
  try {
    await pool.query("DELETE FROM winext.duels WHERE id=$1", [room]);
    await pool.query("DELETE FROM winext.public_challenge_reservations WHERE challenge_id=$1", [challenge]);
    await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])", [users.map((u) => u.id)]);
  } finally {
    await pool.end();
    if (dirname(resolve(qaDir)) === resolve(tmpdir()) && basename(qaDir).startsWith("winext-account-qa-"))
      await rm(qaDir, { recursive: true, force: true });
  }
}
