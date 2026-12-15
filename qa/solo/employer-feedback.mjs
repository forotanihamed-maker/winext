import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = new URL(process.argv[2] ?? "http://127.0.0.1:4383/");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname));
const out = process.env.QA_SHOTS;
if (out) await mkdir(out, { recursive: true });
const browser =
  process.env.TEST_WEBKIT === "1"
    ? await webkit.launch()
    : await chromium.launch(
        process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }
      );
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    timezoneId: "Asia/Tehran",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage(),
    errors = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(e.message));
  const url = (q) => new URL(q, base).href,
    open = async (q) => page.goto(url(q));
  const btn = (n) => page.getByRole("button", { name: n, exact: true });
  const link = (n) => page.getByRole("link", { name: n, exact: true });
  const shot = async (n) => {
    if (out) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(out, n + ".png") });
    }
  };
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open("./");
  for (const view of ["progress", "activities"]) {
    await page.locator(`.primary-dock .dock-link[href*="${view}"]`).tap();
    const active = page.locator(`body[data-view="${view}"] .dock-link[aria-current="page"]`);
    await active.waitFor();
    assert.ok(await active.evaluate(el => {
      const style = getComputedStyle(el);
      return style.filter === "none" && style.animationName === "none" &&
        getComputedStyle(el, "::after").animationName === "none" &&
        parseFloat(style.transitionDuration) <= .12;
    }), "Side links should not flash or keep animating after navigation to " + view);
    await page.locator(".dock-main").tap();
    await page.locator('body[data-view="home"]').waitFor();
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await btn("صندوق پیام‌ها").click();
  await btn("دعوت‌نامه‌ها").click();
  await link("مشاهدهٔ دعوت").waitFor();
  await btn("همه موارد").click();
  await shot("inbox-phone");
  await page.getByLabel("جست‌وجوی کاربران و چالش‌ها").fill("رضا");
  await btn("ارسال انرژی به رضا").click();
  await page.getByText(/در نسخهٔ آنلاین با حساب/).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".inbox-button[data-unread]").count(), 0);
  await link("اهداف").click();
  await btn("افزودن هدف به اهداف هفتگی").click();
  assert.equal(await page.locator("input[type=file]").count(), 0);
  await page.getByLabel("عنوان هدف").fill("گزارش همین هفته");
  await btn("ذخیرهٔ هدف").click();
  await btn("افزودن هدف به اهداف ۱ ماهه").click();
  assert.equal(await page.locator("input[type=file]").count(), 0);
  await page.keyboard.press("Escape");
  await btn("بازگشت به صفحهٔ قبل").click();
  await link("اهداف").waitFor();
  await open("?view=activities");
  await page.locator(".activity-letters button").first().waitFor();
  assert.equal(await page.locator(".activity-grid a").count(), 4);
  assert.equal(await link("ورزش").getAttribute("href"), "?view=run");
  assert.equal(await page.locator(".activity-tools .page-return").count(), 0);
  assert.equal(await page.locator(".activity-tools button").count(), 2);
  await link("سطح‌ها").click();
  await btn("بستن سطح‌ها").click();
  await page.locator(".activity-letters").waitFor();
  assert.equal(await page.locator(".activity-letters [data-complete=true]").count(), 0);
  await btn("D، نظم شخصی").click();
  assert.equal(await page.locator(".activity-letters [data-complete=true]").count(), 0);
  await page.locator(".activity-D").click();
  await page.getByLabel("روتین صبح", { exact: true }).fill("پیاده‌روی");
  await btn("ذخیرهٔ روتین").click();
  await btn("انجام دادم").click();
  await btn("بازگشت به صفحهٔ قبل").click();
  await page.waitForSelector(".activity-letters button:first-child[data-complete=true]");
  await link("باز کردن وینر").click();
  const drawer = btn("اهداف هفتگی");
  await drawer.scrollIntoViewIfNeeded();
  async function swipeDrawer(distance) {
    if (browser.browserType().name() === "chromium") {
      const box = await drawer.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      const session = await ctx.newCDPSession(page);
      try {
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + distance }] });
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } finally {
        await session.detach();
      }
    } else {
      await drawer.evaluate((el, dy) => {
        for (const [type, y] of [["touchstart", 120], ["touchend", 120 + dy]]) {
          const event = new Event(type, { bubbles: true, cancelable: true });
          Object.defineProperty(event, type === "touchstart" ? "touches" : "changedTouches", { value: [{ clientY: y }] });
          el.dispatchEvent(event);
        }
      }, distance);
    }
  }
  await swipeDrawer(-60);
  await link("گزارش همین هفته").waitFor();
  await drawer.scrollIntoViewIfNeeded();
  await swipeDrawer(60);
  await link("گزارش همین هفته").waitFor({ state: "hidden" });
  await drawer.click();
  await link("گزارش همین هفته").click();
  await btn("ثبت انجام در این روز").click();
  await page.locator(".winner-letters").waitFor();
  await open("?view=personal&day=2000-01-01");
  await btn("اهداف هفتگی").click();
  assert.equal(await link("گزارش همین هفته").count(), 0);
  await link("نوشتن هدف این هفته").waitFor();
  for (const [view, topic] of [["calm","آرامش درونی"],["mind","رشد ذهنی"]]) {
    await open("?view=" + view);
    await btn("پخش صدای باران").click();
    await btn("توقف صدای باران").waitFor();
    await btn("رفتن به پادکست رایگان").click();
    const podcastAvailable = Boolean(await page.locator(".sound-card audio").getAttribute("src"));
    assert.equal(await btn("پخش پادکست " + topic).isEnabled(), podcastAvailable);
    if (!podcastAvailable) await page.getByText("در انتظار انتشار", { exact: true }).waitFor();
    await btn("بازگشت به موسیقی").click();
    assert.equal(await btn("پخش صدای باران").isEnabled(), true);
    assert.equal(await page.locator(".sound-card audio").evaluate(el=>el.paused),true);
  }
  await link("۲۱ روز تمرکز ذهن").click();
  await page.waitForURL(/item=focus/);
  await open("?view=progress&tab=duel");
  const list = page.locator(".ph-results-scroll");
  await link("شنا سوئدی، دوئل فعال").waitFor();
  await shot("duels-phone");
  for (const [w, h] of [
    [1000, 1500],
    [320, 640],
    [390, 844],
    [844, 390],
    [1365, 768],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await list.evaluate(async (el) => {
      el.scrollTop = 0;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const controls = page.locator(".ph-actions,.ph-saved"),
      before = await controls.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    assert.deepEqual(await controls.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top)), before);
    const visible = await page.evaluate(() => {
      const actions = document.querySelector(".ph-actions").getBoundingClientRect();
      const search = document.querySelector(".ph-search").getBoundingClientRect();
      const results = document.querySelector(".ph-results-scroll").getBoundingClientRect();
      const dock = document.querySelector(".primary-dock").getBoundingClientRect();
      const plus = document.querySelector(".ph-plus").getBoundingClientRect();
      const row = getComputedStyle(document.querySelector(".ph-actions"));
      const behind = document.elementFromPoint(results.left + 15, plus.top + plus.height / 2);
      return search.bottom <= results.top + 1 && results.height > 0 && Math.abs(results.bottom-actions.bottom) <= 1 &&
        behind?.closest(".ph-results-scroll") && actions.width < results.width && row.pointerEvents === "none" &&
        actions.bottom <= dock.top + 1 && Math.abs(results.right - plus.right) < 6 &&
        row.backgroundImage === "none" && row.backgroundColor === "rgba(0, 0, 0, 0)" &&
        Array.from(document.querySelectorAll(".ph-actions a")).every(el => {
          const style = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2)) &&
            style.backgroundImage === "none" && style.backgroundColor === "rgba(0, 0, 0, 0)";
        });
    });
    assert.ok(visible, "Transparent controls must leave the cards and search unobstructed at " + w);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), w + "x" + h);
    if (w === 1000) {
      await list.evaluate((el) => (el.scrollTop = 0));
      await shot("duels-reference");
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await link("پلانک، مشاهده و آمادگی").click();
  await page.getByRole("dialog", { name: "آماده‌سازی دوئل" }).waitFor();
  assert.equal(await link("سوابق دوئل").count(), 0);
  await btn("بستن").click();
  await link("شنا سوئدی، دوئل فعال").click();
  await link("سوابق دوئل").click();
  await link("نظرات").click();
  await btn("نوشتن نظر").waitFor();
  await shot("paired-comments");
  await open("?view=progress&screen=day&item=morning&day=2");
  await btn("افتخارات و عملکرد").tap();
  await page.locator(".honors-week li").nth(6).waitFor();
  await shot("honors");
  const photo = page.locator('.honors-art[data-photo="true"]');
  await page.getByLabel("انتخاب عکس", { exact:true }).setInputFiles(
    fileURLToPath(new URL("../../web/src/assets/progress/coach-winner.png", import.meta.url))
  );
  await photo.waitFor();
  await page.reload();
  await photo.evaluate(image => image.decode());
  await btn("بستن").tap();
  await page.locator(".ph-day-head").waitFor();
  assert.equal(new URL(page.url()).searchParams.get("day"), "2");
  await open("?view=progress&screen=coach&item=morning");
  await page.locator(".coach-top li").nth(4).waitFor();
  await shot("coach");
  await btn("مشاهده همه").tap();
  await page.locator("dialog[open] .coach-people").waitFor();
  await btn("بستن").click();
  await page.locator("dialog[open]").waitFor({ state:"hidden" });
  await page.locator(".coach-dash img").evaluateAll(images => Promise.all(images.map(img => img.decode())));
  for (const [width,height] of [[320,568],[390,844],[844,390],[641,960],[1366,768]]) {
    await page.setViewportSize({width,height});
    const layout = await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const last = document.querySelector(".coach-top li:last-child").getBoundingClientRect();
      const more = document.querySelector(".coach-top button").getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth - innerWidth, gap: more.left - last.right };
    });
    assert.ok(layout.overflow <= 1 && layout.gap >= 0, "Coach layout at " + width + " " + JSON.stringify(layout));
  }
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log(
    "PASS inbox, navigation, weekly separation, activity completion, audio, floating controls, duels, challenge photos and coach layout."
  );
} finally {
  await browser.close();
}
