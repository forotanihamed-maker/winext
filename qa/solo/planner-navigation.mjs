import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = new URL(process.argv[2] ?? "http://127.0.0.1:4371/");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw Error("Use a local build.");
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: "chrome" });

async function assertIconsCentered(page, selector = ".icon-button") {
  const values = await page.locator(selector).evaluateAll(controls => controls.flatMap(control => {
    const svg = control.querySelector("svg");
    if (!svg || control.closest("[inert]") || !control.getClientRects().length) return [];
    const frame = control.getBoundingClientRect();
    const glyph = svg.getBoundingClientRect();
    return [{
      name: control.getAttribute("aria-label"),
      dx: glyph.left + glyph.width / 2 - frame.left - frame.width / 2,
      dy: glyph.top + glyph.height / 2 - frame.top - frame.height / 2,
      width: glyph.width,
      height: glyph.height,
    }];
  }));
  assert.ok(values.length, "No visible controls matched " + selector);
  for (const value of values) {
    assert.ok(value.width > 0 && value.height > 0);
    assert.ok(Math.max(Math.abs(value.dx), Math.abs(value.dy)) < 0.6, JSON.stringify(value));
  }
}

async function checkGuestNavigation(width, height, touch) {
  const page = await browser.newPage({
    viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: "reduce",
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const link = name => page.getByRole("link", { name, exact: true });
  async function headerBounds(view) {
    await page.locator(`body[data-view="${view}"] .primary-header`).waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    return page.locator(".primary-header .icon-button, .primary-header .wordmark").evaluateAll(items =>
      items.map(el => {
        const {x,y,width,height} = el.getBoundingClientRect();
        return [x,y,width,height];
      }));
  }

  await page.goto(base.href);
  await assertIconsCentered(page, ".app-header .icon-button");
  const homeHeader = await headerBounds("home");
  await button("صندوق پیام‌ها").click();
  await page.getByRole("dialog", { name: "صندوق پیام‌ها" }).waitFor();
  await assertIconsCentered(page, "dialog .icon-button");
  await page.keyboard.press("Escape");
  await button("منو").click();
  const menu = page.getByRole("dialog", { name: "منوی پروفایل" });
  const rect = await menu.boundingBox();
  assert.ok(rect && rect.x < 1 && rect.width <= width * .5 + 1 && rect.width > 0);
  await menu.getByRole("button", { name: "بستن", exact: true }).click();

  await page.locator(".pathway-list").getByRole("link", { name: "نظم شخصی", exact: true }).click();
  await page.locator(".sleep-times").waitFor();
  await assertIconsCentered(page);
  const dayControls = await page.locator(".routine-page .planner-date nav button").evaluateAll(items =>
    items.map(el => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]));
  assert.equal(dayControls.length, 0);
  await button("ویرایش روتین صبح").click();
  const routineText = page.getByRole("textbox", { name: "روتین صبح", exact: true });
  assert.equal(await routineText.evaluate(el => el === document.activeElement), true);
  await button("منو").click();
  await page.getByRole("dialog", { name: "منوی پروفایل" }).getByRole("button", { name: "بستن" }).click();
  assert.equal(await link("اهداف و کارها").count(), 0);
  await page.goBack();
  await page.locator(".dock").getByRole("link", { name:"نظم شخصی" }).click();
  await page.getByRole("navigation", { name: "حوزه‌های فعالیت" }).waitFor();
  await assertIconsCentered(page);
  const discHeader = await headerBounds("activities");
  assert.equal(discHeader.length, homeHeader.length);
  for (const [i, bounds] of discHeader.entries()) {
    assert.ok(bounds.every((value,j) => Math.abs(value - homeHeader[i][j]) <= 1),
      `Header control ${i} at ${width}×${height}: home=${homeHeader[i]}, DISC=${bounds}`);
  }
  if (width <= 700 && height > width) {
    const gap = await page.evaluate(() => document.querySelector(".activity-tools").getBoundingClientRect().top -
      document.querySelector(".activity-letters").getBoundingClientRect().bottom);
    assert.ok(gap >= 16, "DISC and its lower controls need separate rows");
  }
  if (width === 683 && process.env.SCREENSHOT_DIR) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, "activity-hub.png") });
  }
  await link("باز کردن وینر").click();
  await page.getByRole("heading", { name: "Winext", exact: true }).waitFor();
  await assertIconsCentered(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Drawer overflows");
  assert.equal(await button("روز قبل").count(),0);
  assert.equal(await link("روتین و خواب").count(),0);
  await page.locator(".winner-age").waitFor();
  assert.equal(await button("افزودن هدف ماهانه").count(), 0);
  await page.locator(".goal-row").first().click();
  await page.getByRole("heading",{name:"اهداف من",exact:true}).waitFor();
  await page.locator('.goal-item[aria-current="true"]').click();
  await assertIconsCentered(page, "dialog .dialog-close");
  await button("بستن پنجره").click();
  await button("بازگشت به وینر").click();
  await page.locator(".planner-drawer").waitFor();
  const selectedDay = new URL(page.url()).searchParams.get("day");
  await link("بستن وینر و بازگشت به فعالیت‌ها").click();
  await page.waitForURL(/view=activities/);
  assert.equal(new URL(page.url()).searchParams.get("day"), selectedDay);
  await page.goBack();
  await page.locator(".dock-main").waitFor();

  for (const view of ["calm", "mind"]) {
    await page.goto(new URL("?view=" + view, base).href);
    await page.locator(".sound-button").waitFor();
    if (view === "calm") assert.equal(await button("اعلان‌ها").count(), 0);
    await assertIconsCentered(page);
  }
  await page.close();
}

try {
  const viewports = [
    [500, 572, false], [390, 844, true], [320, 568, true],
    [844, 390, true], [683, 1024, false], [1366, 768, false],
  ];
  for (const viewport of viewports) await checkGuestNavigation(...viewport);

  const page = await browser.newPage();
  const start = new Date("2026-12-07T10:00:00Z");
  await page.clock.install({ time: start });
  await page.goto(new URL("?view=activities", base).href);
  await page.clock.pauseAt(new Date(start.getTime() + 60000));
  for (const [key, duration] of [["D", 5000], ["I", 3000], ["S", 3000], ["C", 3000]]) {
    await page.getByRole("button", { name: new RegExp("^" + key + "،") }).click();
    const target = page.locator(".activity-" + key);
    assert.equal(await target.getAttribute("data-lit"), "true");
    assert.equal(await page.locator(".activity-tile[data-lit]").count(), 1);
    await page.clock.fastForward(duration - 1);
    assert.equal(await target.getAttribute("data-lit"), "true");
    await page.clock.fastForward(1);
    await page.locator(".activity-tile[data-lit]").waitFor({ state: "detached" });
    assert.equal(new URL(page.url()).searchParams.get("view"), "activities");
  }

  await page.goto(new URL("?view=personal&day=2026-12-05", base).href);
  await page.getByRole("link", { name: "بستن وینر و بازگشت به فعالیت‌ها" }).click();
  assert.equal(new URL(page.url()).searchParams.get("day"), "2026-12-05");
  await page.getByRole("link", { name: "باز کردن وینر" }).click();
  assert.equal(new URL(page.url()).searchParams.get("day"), "2026-12-05");
  console.log("Passed icon center checks at six viewports, menu, guest navigation, drawer close/Back, selected day and four DISC timers.");
} finally {
  await browser.close();
}
