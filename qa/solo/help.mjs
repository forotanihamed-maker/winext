import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = new URL(process.argv[2] ?? "http://127.0.0.1:4371/");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw Error("Use a local production build.");
const browser = process.env.TEST_WEBKIT ? await webkit.launch() :
  await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const context = await browser.newContext({ viewport: { width: 1024, height: 1536 }, locale: "fa-IR", reducedMotion: "reduce" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const forbidden = [];
context.on("request", r => {
  const u = new URL(r.url());
  if (u.protocol.startsWith("http") && (u.origin !== base.origin || /\/api\//.test(u.pathname))) forbidden.push(u.pathname);
});
const button = name => page.getByRole("button", { name, exact: true });
const link = name => page.getByRole("link", { name, exact: true });
const tab = name => page.getByRole("tab", { name, exact: true });
const about = page.getByRole("dialog", { name: "درباره ما و قوانین", exact: true });
const tutor = page.getByRole("dialog", { name: "آموزش برنامه", exact: true });
const menu = page.getByRole("dialog", { name: "منوی پروفایل", exact: true });
async function capture(name) {
  if (!process.env.SCREENSHOT_DIR) return;
  await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, name + ".png") });
}
async function checkGeometry(selector) {
  // In Chromium a resized modal can fit while its fonts still refer to the previous viewport.
  await page.waitForFunction(s => {
    const el = document.querySelector(s);
    if (!el) return false;
    const w=innerWidth, h=innerHeight, wide=w>h && h<=520;
    const about=s.includes("about");
    const width=about
      ? (wide ? Math.min(w*.96,650) : Math.min(w,Math.max(420,h*2/3),1024))
      : (wide ? Math.min(w*.92,540) : Math.min(w-20,Math.max(350,Math.min(w*.65,h*.435)),660));
    const expectedFont=about ? Math.max(26,Math.min(57,.054*el.clientWidth)) : Math.max(18,Math.min(27,.042*el.clientWidth));
    const title = el.querySelector("h1");
    return Math.abs(el.getBoundingClientRect().width-width)<1.5 && Math.abs(parseFloat(getComputedStyle(title).fontSize)-expectedFont)<1;
  }, selector, { timeout: 12000 });
  const result = await page.locator(selector).evaluate(el => {
    const rect = el.getBoundingClientRect();
    const emblem=el.querySelector(".help-about-head img"), first=el.querySelector(".help-about-card");
    const emblemFits=!emblem || emblem.getBoundingClientRect().bottom<=first.getBoundingClientRect().top;
    const centered = [...el.querySelectorAll(".help-close, .help-back, .help-play")].every(b => {
      const r = b.getBoundingClientRect(), icon = b.querySelector("svg").getBoundingClientRect();
      return Math.abs((r.left+r.right-icon.left-icon.right)/2)<1 && Math.abs((r.top+r.bottom-icon.top-icon.bottom)/2)<1;
    });
    return { fit: emblemFits && el.scrollWidth <= el.clientWidth + 1 && rect.left >= -1 && rect.right <= innerWidth+1, centered,
      bounds: [innerWidth, el.clientWidth, el.scrollWidth, rect.left, rect.right] };
  });
  assert.ok(result.fit && result.centered, selector + " " + JSON.stringify(result));
}
async function playLesson(name) {
  await tab(name).click();
  await button("پخش راهنمای " + name).click();
  await page.waitForFunction(() => {
    const v=document.querySelector(".help-video video");
    return v && !v.paused && v.currentTime > .1 && Math.abs(v.duration-18)<.2 && v.videoWidth === 854;
  });
  await page.locator("video").evaluate(v => { v.pause(); v.currentTime=12.5; });
  await page.waitForFunction(() => { const v=document.querySelector("video"); return !v.seeking && v.currentTime>=12; });
}
try {
  await page.goto(base.href);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await button("منو").click();
  await menu.waitFor();
  await capture("menu");
  await context.setOffline(true);
  await link("آموزش برنامه").click();
  await tutor.waitFor();
  assert.equal(new URL(page.url()).searchParams.get("help"), "tutorial");
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".help-play:enabled").waitFor();
  for (const [w,h] of [[1024,1536],[390,844],[320,568],[844,390],[1440,900]]) {
    await page.setViewportSize({width:w,height:h}); await checkGeometry(".help-tutorial-dialog");
    await capture("tutorial-"+w+"x"+h);
  }
  await page.setViewportSize({width:390,height:844});
  await tab("اصلی").focus(); await page.keyboard.press("ArrowLeft");
  assert.equal(await tab("نظم شخصی").getAttribute("aria-selected"), "true");
  for (const name of ["نظم شخصی","پیشرفت","اصلی"]) await playLesson(name);
  await page.getByText("مشاهدهٔ بیشتر",{exact:true}).click();
  const homeSteps = page.locator(".help-lesson:not([hidden]) details ol li");
  assert.equal(await homeSteps.count(),5);
  assert.match((await homeSteps.allTextContents()).join(" "), /پروفایل عمومی/);
  await capture("expanded");
  await button("بستن آموزش برنامه").click();
  await tutor.waitFor({state:"detached"});
  await menu.waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "آموزش برنامه" && document.activeElement?.tagName === "A");
  await link("درباره ما").click();
  await about.waitFor();
  assert.equal(await about.locator(".help-about-card h2").count(),4);
  for (const [w,h] of [[1024,1536],[390,844],[320,568],[844,390],[1440,900]]) {
    await page.setViewportSize({width:w,height:h}); await checkGeometry(".help-about-dialog");
    await capture("about-"+w+"x"+h);
  }
  await page.goBack(); await about.waitFor({state:"detached"}); await menu.waitFor();
  await page.goForward(); await about.waitFor();
  await page.keyboard.press("Escape"); await about.waitFor({state:"detached"}); await menu.waitFor();
  await page.goto(new URL("?help=tutorial",base).href); await page.reload();
  await tutor.waitFor(); await playLesson("پیشرفت");
  await button("بستن آموزش برنامه").click(); await tutor.waitFor({ state:"detached" });
  assert.equal(new URL(page.url()).searchParams.has("help"), false);
  await page.goto(new URL("?view=account&launch=pwa&help=about",base).href);
  await about.waitFor();
  assert.equal(await about.locator(".help-about-card").count(),4);
  assert.deepEqual(errors,[]); assert.deepEqual(forbidden,[]);

  const loginContext = await browser.newContext();
  try {
    await loginContext.route("**/api/**", r => r.fulfill({ status:401, contentType:"application/json", body:'{"error":"unauthenticated"}' }));
    const login = await loginContext.newPage();
    await login.goto(new URL("?view=account",base).href);
    const phone = login.getByRole("textbox").first();
    await phone.fill("09120000000");
    await login.getByRole("link",{name:"شرایط استفاده و سیاست حریم خصوصی"}).click();
    await login.getByRole("dialog",{name:"درباره ما و قوانین"}).waitFor();
    await login.getByRole("button",{name:"بازگشت",exact:true}).click();
    assert.equal(await phone.inputValue(),"09120000000");
  } finally { await loginContext.close(); }
  console.log("Passed offline guest help, all three clips and seeking, direct links, menu focus, history and five layouts.");
} finally { await browser.close(); }
