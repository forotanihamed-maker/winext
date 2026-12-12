import assert from "node:assert/strict";
import { verifyMobileProfile } from "./profile-mobile.mjs";
import { offlineOrigin } from "../offline-origin.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium, webkit, devices } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const origin = await offlineOrigin(process.argv[2]);
const base = origin.base;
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
    setDisconnected:origin.disconnect
  });
  await page.goto(base.href);
  await button(page, "منو").click();
  const menu = dialog("منوی پروفایل");
  const owner = dialog("اطلاعات حساب");
  const card = dialog("پروفایل عمومی");
  await menu.waitFor();
  assert.deepEqual(await menu.locator("nav .sheet-row").allTextContents(),
    ["مسیر رشد","توسعه‌دهندگان","اطلاعات حساب","پشتیبانی","دعوت","آموزش برنامه","درباره ما"]);
  await capture("drawer");
  await link(menu, "مسیر رشد").click();
  const growth = dialog("مسیر رشدم");
  await growth.locator(".growth-days li").first().waitFor();
  assert.equal(await growth.locator("time").count(), 7);
  assert.equal(await growth.locator('[data-done="true"]').count(), 0);
  const firstDay = growth.locator("details").first();
  await firstDay.locator("summary").click({delay:620});
  const enlarged=page.locator(".growth-preview[open]");
  await enlarged.waitFor();
  await button(enlarged, "بستن تصویر").click();
  assert.equal(await growth.locator(".art-menu").count(),0);
  await firstDay.locator("summary").click();
  assert.equal(await firstDay.locator("p").innerText(), "انجام کاری ثبت نشده");
  await button(growth, "رفتن به روز اول این مسیر").click();
  assert.equal(await growth.locator("li:last-child summary").evaluate(el => el === document.activeElement), true);
  await button(growth, "بستن").click(); await menu.waitFor();
  assert.equal(await link(menu, "مسیر رشد").evaluate(a => document.activeElement === a), true);
  await link(menu, "توسعه‌دهندگان").click();
  const developers = dialog("توسعه‌دهندگان");
  await developers.waitFor();
  await developers.getByRole("spinbutton", { name: "تعداد شرکت‌کنندگان" }).fill("500");
  await developers.getByRole("spinbutton", { name: "مقدار روز چالش" }).fill("7");
  assert.deepEqual(await developers.locator(".dev-rank span").allTextContents(), ["آغاز مسیر","موفقیت چشمگیر","افتخار بزرگ"]);
  assert.ok(await button(developers, "محاسبه میزان درآمد").isDisabled());
  assert.ok(await developers.getByRole("textbox", { name: "شماره شبا" }).isDisabled());
  assert.ok(await button(developers, "تغییر شماره شبا").isDisabled());
  await button(developers, "بستن").click(); await menu.waitFor();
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
  const previousAccount=await page.evaluate(()=>localStorage.getItem("winext:sample-account:v1"));
  const file=page.waitForEvent("download");
  await button(owner,"گرفتن تصویر صفحه").click();
  assert.match((await file).suggestedFilename(),/^WINEXT-profile\.(png|svg)$/);
  assert.equal(await page.evaluate(()=>localStorage.getItem("winext:sample-account:v1")),previousAccount);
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
  origin.disconnect(true);
  if (!process.env.TEST_WEBKIT) await context.setOffline(true);
  await page.goto(new URL("?person=growth", base).href);
  await growth.locator(".growth-days").waitFor();
  await button(growth, "بستن").click();
  await button(page,"منو").click();
  await menu.waitFor();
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
} finally { origin.close(); await browser.close(); }
