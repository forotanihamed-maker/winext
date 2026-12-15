import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readdir, rm, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createPool } from "../../backend/src/db.ts";
import { createApi } from "../../backend/src/server.ts";
import { migrate } from "../../backend/src/migrate.ts";
import { configuredMedia } from "../../backend/src/media-store.ts";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.argv[2] || "http://127.0.0.1:4383/";
assert.equal(new URL(base).hostname, "127.0.0.1");
assert.ok(process.env.TEST_DATABASE_URL);
const pool = createPool(process.env.TEST_DATABASE_URL);
const directory = await mkdtemp(join(tmpdir(), "winext-achievements-"));
const users = [randomUUID(), randomUUID(), randomUUID()];
const api = createApi(
  pool,
  async (req) => users[Number(req.headers["test-actor"])] ?? null,
  undefined,
  undefined,
  configuredMedia({ WINEXT_MEDIA_DIR: directory, WINEXT_FFMPEG: process.env.WINEXT_FFMPEG })
);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
const errors = [];
try {
  await migrate(pool);
  await pool.query(
    "INSERT INTO winext.users(id,display_name) SELECT id,'همنورد' FROM unnest($1::uuid[]) AS u(id)",
    [users]
  );
  await pool.query("UPDATE winext.users SET role='content_admin' WHERE id=$1", [users[2]]);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  async function account(i) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await page.addInitScript(() => {
      localStorage.setItem("winext:known-session", "1");
      Object.defineProperty(navigator, "share", { value: undefined });
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} } });
    });
    page.setDefaultTimeout(65000);
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.route(base + "api/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      const response = await route.fetch({
        url: "http://127.0.0.1:" + api.address().port + url.pathname.slice(4) + url.search,
        headers: { ...req.headers(), "test-actor": String(i) },
      });
      console.log("API", req.method(), url.pathname.split("/")[2], response.status());
      await route.fulfill({ response });
    });
    return page;
  }
  const host = await account(0),
    guest = await account(1),
    admin = await account(2);
  await host.goto(base + "?view=companions");
  await host.getByRole("button", { name: "دعوت از همنورد" }).click();
  await host.getByRole("button", { name: "ورزش", exact: true }).click();
  await host.getByRole("button", { name: "ساخت لینک دعوت" }).click();
  const link = await host.getByLabel("لینک دعوت", { exact: true }).inputValue();
  assert.ok(link.startsWith(base + "?view=companions&invite="));
  await guest.goto(link);
  await guest.getByRole("button", { name: "پذیرش دعوت" }).click();
  await guest.getByText("همراهی ثبت شد.", { exact: false }).waitFor();
  await host.getByText("همراهی ثبت شد.", { exact: false }).waitFor();
  await host.bringToFront();
  const chooser = host.waitForEvent("filechooser");
  await host.getByRole("button", { name: "عکس یادگاری بگیرید" }).click();
  await (await chooser).setFiles("web/src/assets/achievements/partner.png");
  await host
    .locator(".companion-photo")
    .waitFor()
    .catch(async (e) => {
      console.log(await host.locator(".ach-message").allTextContents());
      throw e;
    });
  await host.locator(".companion-photo").evaluate((img) => img.decode());
  await guest.reload();
  await guest.getByText("همراهی ثبت شد.", { exact: false }).waitFor();
  assert.equal(await guest.locator(".companion-photo").count(), 0);
  console.log("Browser pairing, invitation, acceptance, polling and private photo OK");
  await host.goto(base + "?view=records");
  await host.getByRole("button", { name: "ارسال ویدئو" }).click();
  await host.locator(".record-form select").selectOption("pushup");
  await host.locator('input[name="value"]').fill("45");
  const file = (await readdir("dist/assets")).find(
    (name) => name.startsWith("pushup-full-") && name.endsWith(".mp4")
  );
  assert.ok(file);
  await host.locator("input[type=file]").setInputFiles(join("dist/assets", file));
  await host.locator("input[name=iran]").check();
  await host.locator("input[name=region]").fill("تهران");
  await host.locator("input[type=checkbox][required]").check();
  await host.locator(".record-form button[type=submit]").click();
  await host
    .locator(".record-state[data-state=null]")
    .waitFor()
    .catch(async (e) => {
      console.log(await host.locator("[role=alert]").allTextContents());
      throw e;
    });
  await admin.goto(base + "?view=records");
  await admin.locator(".record-review-toggle").click();
  await admin.locator(".record-row").first().click();
  await admin.locator(".record-detail video").evaluate(
    (video) =>
      new Promise((resolve, reject) => {
        video.onloadedmetadata = () => resolve(video.duration);
        video.onerror = () => reject(Error("video playback"));
        video.load();
      })
  );
  await admin.getByRole("button", { name: "تأیید رکورد", exact: true }).click();
  await admin.getByText("رکورد تأیید شد.", { exact: true }).waitFor();
  await host.reload();
  await host.locator(".record-state[data-state=true]").waitFor();
  for (const scope of ["friends", "iran", "world"]) {
    await guest.goto(base + "?view=records&scope=" + scope + "&event=pushup");
    await guest.locator(".record-row").first().waitFor();
    assert.match(await guest.locator(".record-value").first().innerText(), /۴۵/);
    await guest.locator(".record-row").first().click();
    assert.equal(await guest.locator("video").count(), 0);
  }
  console.log("Video upload, reviewer playback and decision, three guest-account tables OK");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  api.closeAllConnections();
  api.close();
  await pool.query("DELETE FROM winext.companion_sessions WHERE host_id=ANY($1::uuid[])", [users]);
  await pool.query("DELETE FROM winext.sport_records WHERE user_id=ANY($1::uuid[])", [users]);
  await pool.query("DELETE FROM winext.media_assets WHERE owner_id=ANY($1::uuid[])", [users]);
  await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])", [users]);
  await pool.end();
  await rm(directory, { force: true, recursive: true });
}
