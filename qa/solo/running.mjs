import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = new URL(process.argv[2] ?? "http://127.0.0.1:4371/");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw Error("Use a local build.");
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const btn = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const errors = [];
const fixedTime = new Date("2026-12-07T08:30:00Z");
function observe(context) {
  context.on("page", page => page.on("pageerror", e => errors.push(e.message)));
  context.on("request", req => {
    const url = new URL(req.url());
    if (url.protocol.startsWith("http") && (url.origin !== base.origin || url.pathname.startsWith("/api/"))) errors.push(url.pathname);
  });
}
async function shellReady(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}
async function elapsedSeconds(page) {
  const text = await page.getByRole("timer").innerText();
  return text.split(":").reduce((seconds, value) => seconds * 60 + Number(value), 0);
}
async function stored(page) {
  return page.evaluate(async () => {
    const db = await new Promise((ok, fail) => {
      const req = indexedDB.open("winext-running"); req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error);
    });
    try {
      return await new Promise((ok, fail) => {
        const tx = db.transaction(["history", "session"]);
        const rows = tx.objectStore("history").getAll(), current = tx.objectStore("session").get("active");
        tx.oncomplete = () => ok({ records: rows.result, active: current.result }); tx.onabort = () => fail(tx.error);
      });
    } finally { db.close(); }
  });
}

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Tehran" });
  observe(ctx);
  await ctx.grantPermissions([], { origin: base.origin });
  const page = await ctx.newPage();
  await page.clock.install({ time: fixedTime });
  await page.goto(base.href);
  await shellReady(page);
  await ctx.setOffline(true);
  await page.reload();
  await link(page, "ورزش").click();
  await btn(page, "شروع دویدن").click();
  await page.getByText("دسترسی به مکان داده نشد. زمان‌سنج ادامه دارد.").waitFor();
  await page.clock.fastForward(65000);
  await btn(page, "مکث").click();
  await btn(page, "ادامه").waitFor();
  const paused = await elapsedSeconds(page);
  assert.ok(paused >= 65 && paused <= 69);
  await page.clock.fastForward(120000);
  await page.reload();
  await btn(page, "ادامه").waitFor();
  assert.equal(await elapsedSeconds(page), paused);
  await btn(page, "ادامه").click();
  await btn(page, "مکث").waitFor();
  await page.clock.fastForward(20000);
  const other = await ctx.newPage();
  await other.goto(new URL("?view=run", base).href);
  await btn(other, "پایان و ثبت").waitFor();
  await Promise.all([page, other].map(p => p.evaluate(() =>
    [...document.querySelectorAll("button")].find(el => el.textContent.includes("پایان و ثبت"))?.click())));
  await btn(page, "شروع دویدن").waitFor();
  const saved = await stored(page);
  assert.equal(saved.records.length, 1);
  assert.ok(saved.records[0].elapsedMs >= (paused + 19) * 1000 && saved.records[0].elapsedMs < (paused + 30) * 1000);
  assert.equal(saved.records[0].distanceM, null);
  await btn(page, "منوی ورزش").click();
  await link(page, "سابقهٔ دویدن").click();
  await page.locator(".run-day[data-trained] button").click();
  assert.equal(await page.getByText("مکان ثبت نشد", { exact: true }).count(), 1);
  await btn(page, "علامت‌زدن روز استراحت").click();
  await btn(page, "برداشتن روز استراحت").waitFor();
  await page.reload();
  await page.locator(".run-day[data-trained] button").click();
  await btn(page, "برداشتن روز استراحت").click();
  await btn(page, "علامت‌زدن روز استراحت").waitFor();
  await btn(page, "هفتهٔ قبل").click();
  await page.waitForFunction(() => document.querySelectorAll(".run-day").length === 7 && !document.querySelector(".run-day[data-trained]"));
  await btn(page, "هفتهٔ بعد").click();
  await page.locator(".run-day[data-trained]").waitFor();
  await btn(page, "منوی ورزش").click();
  assert.ok((await link(page, "تمرین با دوربین").getAttribute("href")).endsWith("practice.html"));
  await ctx.close();

  const gps = await browser.newContext({ viewport: { width: 844, height: 390 }, timezoneId: "Asia/Tehran" });
  observe(gps);
  // Supply timed GPS fixes through the real watch/clear lifecycle; never ask for the tester's location.
  await gps.addInitScript(() => {
    const watchers = new Map(); let next = 0;
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
      watchPosition(ok) { watchers.set(++next, ok); return next; }, clearWatch(key) { watchers.delete(key); },
    } });
    window.feedLatitude = latitude => {
      for (const ok of watchers.values()) ok({ timestamp: Date.now(), coords: {latitude,longitude:51.4,accuracy:5,speed:null} });
      return watchers.size;
    };
    window.watchCount = () => watchers.size;
    let hidden = false;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    window.setHidden = value => { hidden = value; document.dispatchEvent(new Event("visibilitychange")); };
  });
  const route = await gps.newPage();
  await route.clock.install({ time: fixedTime });
  await route.goto(new URL("?view=activities", base).href);
  await link(route, "دویدن").click();
  await btn(route, "شروع دویدن").click();
  await route.waitForFunction(() => window.watchCount() === 1);
  await route.evaluate(() => window.feedLatitude(35));
  await route.getByRole("img", { name:"مسیر ثبت‌شدهٔ این دویدن" }).waitFor();
  await route.clock.fastForward(10000);
  await route.evaluate(() => window.feedLatitude(35.000225));
  await route.getByText(/سرعت از ۵ کیلومتر/).waitFor();
  await route.clock.fastForward(10000);
  await route.evaluate(() => window.feedLatitude(35.000625));
  await route.getByText(/سرعت از ۱۰، ۱۵/).waitFor();
  const active = (await stored(route)).active;
  assert.ok(Math.abs(active.distanceM - 69.5) < .3);
  assert.equal(active.peakBand, 15);
  await route.evaluate(() => window.setHidden(true));
  await route.waitForFunction(() => !window.watchCount());
  await route.clock.fastForward(35000);
  await route.evaluate(() => window.setHidden(false));
  await route.waitForFunction(() => window.watchCount() === 1);
  await route.evaluate(() => window.feedLatitude(35.006));
  await btn(route, "مکث").click();
  await route.waitForFunction(() => !window.watchCount());
  await route.clock.fastForward(90000);
  await btn(route, "ادامه").click();
  await route.waitForFunction(() => window.watchCount() === 1);
  await route.evaluate(() => window.feedLatitude(35.01));
  await route.reload();
  await route.waitForFunction(() => window.watchCount() === 1);
  await route.evaluate(() => window.feedLatitude(35.03));
  await link(route, "آزمون یویو").click();
  await route.waitForFunction(() => window.watchCount() === 0);
  await link(route, "دویدن").click();
  await route.waitForFunction(() => window.watchCount() === 1);
  await btn(route, "پایان و ثبت").click();
  await btn(route, "شروع دویدن").waitFor();
  const records = (await stored(route)).records;
  assert.equal(records.length, 1);
  assert.ok(Math.abs(records[0].distanceM - 69.5) < .3);
  assert.ok(!("trail" in records[0]));
  assert.ok(records[0].elapsedMs >= 55000 && records[0].elapsedMs < 70000);
  await gps.close();

  const nativeGps = await browser.newContext({ geolocation: { latitude: 35, longitude: 51.4, accuracy: 5 }, permissions: ["geolocation"] });
  observe(nativeGps);
  const granted = await nativeGps.newPage();
  await granted.goto(new URL("?view=run", base).href);
  await btn(granted, "شروع دویدن").click();
  await btn(granted, "مکث").waitFor();
  // Chromium may initially deliver the position configured before the run began.
  await nativeGps.setGeolocation({ latitude: 35, longitude: 51.4, accuracy: 5 });
  await granted.getByRole("img", { name: "مسیر ثبت‌شدهٔ این دویدن" }).waitFor();
  await btn(granted, "پایان و ثبت").click();
  await btn(granted, "شروع دویدن").waitFor();
  assert.equal((await stored(granted)).records[0].distanceM, 0);
  for (const [view, width, height] of [
    ["run", 683, 1024], ["run-week", 1024, 1536], ["run", 390, 844],
    ["run", 320, 568], ["run", 844, 390], ["run", 1900, 900],
  ]) {
    await granted.setViewportSize({ width, height });
    await granted.goto(new URL("?view=" + view, base).href);
    await granted.locator(view === "run" ? ".run-start:enabled" : ".run-day-toggle").first().waitFor();
    await granted.evaluate(() => document.fonts.ready);
    const geometry = await granted.evaluate(() => {
      const centre = el => { const r = el.getBoundingClientRect(); return r.x + r.width / 2; };
      const menu = document.querySelector(".run-menu");
      const start = document.querySelector(".run-start");
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        menuOffCentre: Math.abs(centre(menu) - centre(menu.querySelector("svg"))),
        startOffCentre: start ? Math.abs(centre(start) - centre(start.querySelector("img"))) : 0,
        metricsEnd: document.querySelector(".run-metrics")?.getBoundingClientRect().bottom,
      };
    });
    assert.ok(!geometry.overflow && geometry.menuOffCentre < 1 && geometry.startOffCentre < 1);
    if (width === 844) assert.ok(geometry.metricsEnd < height, "Landscape controls and metrics must be visible together");
    if (process.env.SCREENSHOT_DIR) {
      await granted.screenshot({ path: join(process.env.SCREENSHOT_DIR, view + "-" + width + "x" + height + ".png") });
    }
  }
  await nativeGps.close();
  const unavailable = await browser.newContext();
  observe(unavailable);
  await unavailable.addInitScript(() => Object.defineProperty(navigator, "geolocation", {
    configurable: true, value: { watchPosition() { throw new DOMException("Location is unavailable", "SecurityError"); } },
  }));
  const withoutSensor = await unavailable.newPage();
  await withoutSensor.goto(new URL("?view=run", base).href);
  await btn(withoutSensor, "شروع دویدن").click();
  await withoutSensor.getByText("فعلاً موقعیت دستگاه دریافت نمی‌شود. زمان‌سنج ادامه دارد.").waitFor();
  await btn(withoutSensor, "پایان و ثبت").click();
  await btn(withoutSensor, "شروع دویدن").waitFor();
  assert.equal((await stored(withoutSensor)).records[0].distanceM, null);
  await unavailable.close();
  assert.deepEqual(errors, []);
  console.log("Passed both guest entries, denied location, offline stopwatch/reload/history, cross-tab finish, weekly rest days and measured GPS segments.");
} finally { await browser.close(); }
