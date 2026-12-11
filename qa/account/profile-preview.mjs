import assert from "node:assert/strict";
import { verifyMobileProfile } from "./profile-mobile.mjs";
import { createServer, get } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium, webkit, devices } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const source = new URL(process.argv[2] ?? "http://127.0.0.1:4371/");
if (source.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(source.hostname)) throw Error("Use a local build.");
// Disconnect only the test origin. This exercises a real network loss in both browser engines.
let disconnected = false;
const relay = createServer((req, res) => {
  if (disconnected) { req.socket.destroy(); return; }
  const url = new URL(req.url, source);
  if (req.method !== "GET" || url.origin !== source.origin || url.pathname.startsWith("/api/")) { res.writeHead(404).end(); return; }
  const upstream = get(url, { timeout: 15000 }, response => {
    res.writeHead(response.statusCode, response.headers);
    response.pipe(res);
  });
  upstream.on("timeout", () => upstream.destroy());
  upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
});
await new Promise(resolve => relay.listen(0, "127.0.0.1", resolve));
const base = new URL(source.pathname, "http://127.0.0.1:" + relay.address().port);
const browser = process.env.TEST_WEBKIT ? await webkit.launch() :
  await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const context = await browser.newContext({ viewport: { width: 640, height: 960 }, locale: "fa-IR", reducedMotion: "reduce" });
const page = await context.newPage();
page.setDefaultTimeout(25000);
const privateRequests = [], errors = [];
context.on("request", r => {
  const url = new URL(r.url());
  if (/^https?:$/.test(url.protocol) && (url.origin !== base.origin || url.pathname.startsWith("/api/"))) privateRequests.push(url.href);
});
page.on("pageerror", e => errors.push(e.message));
const dialog = (name) => page.getByRole("dialog", { name, exact: true });
const button = (parent, name) => parent.getByRole("button", { name, exact: true });
const link = (parent, name) => parent.getByRole("link", { name, exact: true });
async function capture(name, target = page) {
  if (!process.env.SCREENSHOT_DIR) return;
  await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
  await target.evaluate(() => document.fonts.ready);
  await target.screenshot({ path: join(process.env.SCREENSHOT_DIR, name + ".png"), scale: "css" });
}
async function fits(el) {
  const dims = await el.evaluate(d => ({ width: d.clientWidth, content: d.scrollWidth, right: d.getBoundingClientRect().right, vw: innerWidth }));
  assert.ok(dims.content <= dims.width + 2 && dims.right <= dims.vw + 1, JSON.stringify(dims));
}
async function decode(dataUrl) {
  await page.addScriptTag({ path: require.resolve("jsqr") });
  return page.evaluate(async src => {
    const img = new Image(); img.src = src; await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext("2d"); ctx.drawImage(img, 0, 0);
    const bits = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return window.jsQR(bits.data, bits.width, bits.height)?.data;
  }, dataUrl);
}
try {
  await verifyMobileProfile({
    browser, device: devices[process.env.TEST_WEBKIT ? "iPhone 13" : "Pixel 7"], base, capture,
    setDisconnected(value) { disconnected = value; if (value) relay.closeAllConnections(); }
  });
  await page.goto(base.href);
  await button(page, "منو").click();
  const menu = dialog("منوی پروفایل");
  const owner = dialog("اطلاعات حساب");
  const card = dialog("پروفایل عمومی");
  await menu.waitFor();
  assert.deepEqual(await menu.locator("nav .sheet-row").allTextContents(),
    ["توسعه‌دهندگان","اطلاعات حساب","پشتیبانی","دعوت","آموزش برنامه","درباره ما"]);
  await capture("drawer");
  await link(menu, "توسعه‌دهندگان").click();
  await dialog("توسعه‌دهندگان").waitFor();
  assert.ok(await button(dialog("توسعه‌دهندگان"), "تغییر شماره شبا").isDisabled());
  await button(dialog("توسعه‌دهندگان"), "بستن").click(); await menu.waitFor();
  await link(menu, "پشتیبانی").click();
  const support = dialog("پشتیبانی");
  await support.getByLabel("متن پیشنهاد").fill("تست");
  assert.ok(await button(support, "ارسال پیشنهاد").isDisabled());
  await button(support, "بستن").click(); await menu.waitFor();
  await link(menu, "اطلاعات حساب").click();
  await owner.waitFor();
  await capture("account");
  await fits(owner);
  assert.equal(await owner.getByRole("textbox", { name: "شماره تلفن" }).isEditable(), false);
  await button(owner, "تأیید تلفن").click();
  assert.match(await owner.locator(".person-inline-help").innerText(), /پیامک/);
  await button(owner, "تنظیم رمز").click();
  assert.match(await owner.locator(".person-inline-help").innerText(), /حساب واقعی/);
  assert.equal(await owner.locator('[type="password"]').count(), 0);
  await button(owner, "تنظیم رمز").click();
  await button(owner, "افزودن").click();
  assert.equal(await owner.getByLabel("ایمیل (اختیاری)").evaluate(el => el === document.activeElement), true);
  await owner.getByLabel("نام کاربری").fill("کاربر آزمون");
  await owner.getByLabel("ملیت", { exact: true }).fill("ایران");
  await owner.getByLabel("ایمیل (اختیاری)").fill("private@example.invalid");
  await owner.getByLabel("تاریخ تولد شمسی").fill("۱۵۰۰/۰۱/۰۱");
  await button(owner, "ذخیره تغییرات").click();
  assert.match(await owner.getByRole("alert").innerText(), /تاریخ/);
  await owner.getByLabel("تاریخ تولد شمسی").fill("۱۳۷۹/۰۲/۱۳");
  await owner.locator('input[type="file"]').setInputFiles({
    name: "avatar.png", mimeType: "image/png",
    buffer: Buffer.from(await page.evaluate(() => {
      const c = document.createElement("canvas"); c.width = 64; c.height = 64;
      const ctx = c.getContext("2d"); ctx.fillStyle = "#349bd8"; ctx.fillRect(0,0,64,64); return c.toDataURL().split(",")[1];
    }), "base64")
  });
  await owner.locator(".person-avatar img").waitFor();
  await button(owner, "ذخیره تغییرات").click();
  assert.match(await owner.getByRole("status").innerText(), /ذخیره شد/);
  await button(owner, "بستن").click(); await menu.waitFor();
  assert.equal(await link(menu, "اطلاعات حساب").evaluate(a => document.activeElement === a), true);
  await link(menu, "مشاهدهٔ پروفایل عمومی").click();
  await card.getByRole("heading", { name: "کاربر آزمون" }).waitFor();
  assert.equal(await card.locator("input").count(), 0);
  assert.doesNotMatch(await card.innerText(), /private@|۱۳۷۹|1379|تلفن|ایمیل|رمز/);
  assert.match(await card.innerText(), /۳۳۵۰/);
  assert.match(await card.innerText(), /نمونه‌های نمایشی/);
  await capture("public");
  await button(card, "بستن").click(); await menu.waitFor();
  assert.equal(await link(menu, "مشاهدهٔ پروفایل عمومی").evaluate(a => document.activeElement === a), true);
  await link(menu, "مشاهدهٔ پروفایل عمومی").click(); await card.waitFor();
  await page.goBack(); await menu.waitFor();
  await page.setViewportSize({ width: 1024, height: 1536 });
  await link(menu, "دعوت").click();
  const invite = dialog("دعوت از دوستان");
  const qr = invite.getByRole("img", { name: "کد QR همین لینک دعوت" });
  await qr.waitFor();
  await capture("invitation");
  const inviteUrl = await invite.getByLabel("لینک دعوت", { exact: true }).inputValue();
  const url = new URL(inviteUrl);
  assert.deepEqual([...url.searchParams.keys()], ["invitation"]);
  assert.match(url.searchParams.get("invitation"), /^sample-[a-f0-9]{32}$/);
  assert.equal(url.origin, base.origin);
  assert.equal(url.pathname, base.pathname);
  assert.equal(await decode(await qr.getAttribute("src")), inviteUrl);
  const downloading = page.waitForEvent("download");
  await link(invite, "دانلود QR").click();
  const downloaded = await downloading;
  assert.equal(downloaded.suggestedFilename(), "WINEXT-invitation.png");
  assert.equal(await decode("data:image/png;base64," + (await readFile(await downloaded.path())).toString("base64")), inviteUrl);
  if (!process.env.TEST_WEBKIT) {
    await context.grantPermissions(["clipboard-read","clipboard-write"], { origin: base.origin });
    await button(invite, "کپی لینک").click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), inviteUrl);
  }
  await page.reload(); await qr.waitFor();
  assert.equal(await invite.getByLabel("لینک دعوت", { exact: true }).inputValue(), inviteUrl);
  assert.equal(new URL(await link(invite, "Telegram").getAttribute("href")).searchParams.get("url"), inviteUrl);
  await invite.evaluate(d => d.querySelector("button[aria-label]").focus());
  const opened = await browser.newContext();
  const other = await opened.newPage();
  await other.goto(inviteUrl);
  const landing = other.getByRole("dialog", { name: "دعوت آزمایشی وینکست" });
  await landing.waitFor();
  assert.doesNotMatch(await landing.innerText(), /کاربر آزمون|private@|تلفن/);
  assert.equal(await other.evaluate(() => localStorage.getItem("winext:sample-account:v1")), null);
  await other.goto(new URL("?invitation=invalid", base).href);
  await other.getByRole("dialog", { name: "دعوت نامعتبر" }).waitFor();
  await opened.close();

  // The installed static shell must also serve bookmarked profile panels while offline.
  await page.waitForFunction(() => !!navigator.serviceWorker);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  disconnected = true;
  relay.closeAllConnections();
  if (!process.env.TEST_WEBKIT) await context.setOffline(true);
  await page.goto(new URL("?person=details", base).href);
  await owner.waitFor();
  assert.equal(await owner.getByLabel("ایمیل (اختیاری)").inputValue(), "private@example.invalid");
  const sibling = await context.newPage();
  await sibling.goto(new URL("?person=details", base).href);
  const siblingForm = sibling.getByRole("dialog", { name: "اطلاعات حساب" });
  await siblingForm.getByLabel("نام کاربری").fill("نام ذخیره‌شده در تب دوم");
  await button(siblingForm, "ذخیره تغییرات").click();
  await siblingForm.getByRole("status").waitFor();
  await owner.getByLabel("نام کاربری").fill("ویرایش هم‌زمان");
  await button(owner, "ذخیره تغییرات").click();
  assert.match(await owner.getByRole("alert").innerText(), /تب دیگری/);
  await sibling.close(); await page.reload(); await owner.waitFor();
  assert.equal(await owner.getByLabel("نام کاربری").inputValue(), "نام ذخیره‌شده در تب دوم");
  await owner.getByLabel("زبان پروفایل").selectOption("en"); await button(owner, "Save changes").click();
  const english = dialog("Account details");
  await english.waitFor();
  await page.goto(new URL("?person=public",base).href); await dialog("Public profile").waitFor();
  await page.goBack(); await english.waitFor();
  await english.getByLabel("Profile language").selectOption("fa"); await button(english, "ذخیره تغییرات").click();
  await owner.waitFor();
  for (const [width,height] of [[320,568],[390,844],[768,1024],[1024,768],[844,390],[1920,1080]]) {
    await page.setViewportSize({width,height});
    await fits(owner);
    if (width === 390) await capture("phone");
    const save = button(owner, "ذخیره تغییرات");
    await save.scrollIntoViewIfNeeded();
    assert.ok(await save.isVisible());
    await page.goto(new URL("?person=invite",base).href);
    await qr.waitFor(); await fits(invite);
    assert.equal(await invite.getByLabel("لینک دعوت",{exact:true}).inputValue(),inviteUrl);
    await page.goto(new URL("?person=details",base).href); await owner.waitFor();
  }
  assert.deepEqual(privateRequests, []);
  assert.deepEqual(errors, []);
  console.log("Passed profile editing, privacy boundary, drawer/Back, persistent invitation, QR decode & download, recipient, locale, offline and responsive checks.");
} finally { relay.close(); relay.closeAllConnections(); await browser.close(); }
