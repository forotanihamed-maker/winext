import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = new URL(process.argv[2] ?? "http://127.0.0.1:4371/");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw Error("Use a local build.");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const unexpected = [];
  page.on("pageerror", e => unexpected.push(e.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin || url.pathname.startsWith("/api/")) {
      unexpected.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  const button = name => page.getByRole("button", {name, exact:true});
  await page.clock.install({ time:new Date(2026, 1, 7, 12) });
  await page.goto(base.href);
  await page.getByRole("link", {name:"رشد ذهنی", exact:true}).first().click();
  for (const [view, width, reference] of [["calm",639,19],["mind",640,20]]) {
    await page.goto(new URL("?view=" + view, base).href);
    for (const [w,h] of [[320,568],[844,390],[width,960]]) {
      await page.setViewportSize({width:w,height:h});
      await page.locator(".calm-start").waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow");
    }
    if (process.env.SCREENSHOT_DIR) await page.screenshot({path:join(process.env.SCREENSHOT_DIR, "solo-actual-" + reference + ".png")});
    await button("پخش صدای باران").click();
    await button("توقف صدای باران").click();
  }
  await button("شروع رشد ذهنی").click();
  await button("۱ دقیقه").click();
  await button("شروع تمرین").click();
  await button("مکث").waitFor();
  await page.clock.fastForward(15000);
  await button("مکث").click();
  await button("ادامه").waitFor();
  const pausedTime = await page.getByRole("timer").innerText();
  await button("بستن").click();
  await page.reload();
  await button("بازگشت به تمرین").click();
  await page.clock.fastForward(120000);
  assert.equal(await page.getByRole("timer").innerText(), pausedTime);
  await button("ادامه").click();
  await button("مکث").waitFor();
  await page.clock.fastForward(60000);
  await page.getByText("۱ دقیقه تمرین در سابقهٔ این دستگاه ثبت شد.").waitFor();
  await button("بازگشت").click();
  await page.reload();
  await page.locator(".session-history strong").filter({hasText:"۱"}).waitFor();
  assert.equal(await page.locator(".day-check:not(.empty)").count(), 1);
  await page.locator(".session-history").click();
  await page.getByRole("dialog").waitFor();
  await button("بستن").click();
  await page.goto(new URL("?view=calm",base).href);
  await button("شروع مدیتیشن").click();
  await button("شروع تمرین").click();
  await button("از نو").click();
  await button("شروع تمرین").waitFor();
  assert.equal(await page.locator(".session-history strong").innerText(), "۰");
  assert.deepEqual(unexpected, []);
  console.log("Passed local guest navigation, audio, layouts, pause and reload, completion, history, reset and activity isolation.");
} finally {
  await browser.close();
}
