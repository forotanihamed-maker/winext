import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { offlineOrigin } from "../offline-origin.mjs";
const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const site = await offlineOrigin(process.argv[2]);
const { base } = site;
const browser = process.env.TEST_WEBKIT === "1" ? await webkit.launch() :
  await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const btn = (p,name) => p.getByRole("button",{name,exact:true});
const errors=[];
const context = await browser.newContext({viewport:{width:854,height:1280}, locale:"fa-IR"});
context.on("page", page => page.on("pageerror", e => errors.push(e.message)));
context.on("request", req => {
  const url = new URL(req.url());
  if (url.protocol.startsWith("http") && (url.origin !== base.origin || url.pathname.startsWith("/api/"))) errors.push(url.pathname);
});
async function snapshot(page) {
  return page.evaluate(async () => {
    const db=await new Promise((ok,fail)=>{const q=indexedDB.open("winext-running");q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error);});
    try {
      return await new Promise((ok,fail)=>{
        const tx=db.transaction("session"); const store=tx.objectStore("session");
        const read=store.get("yoyo:session"), keys=store.getAllKeys();
        tx.oncomplete=()=>ok({ ...read.result, results:keys.result.filter(k=>String(k).startsWith("yoyo:finished:")).length });
        tx.onabort=()=>fail(tx.error);
      });
    } finally {db.close();}
  });
}
async function capture(page,name) {
  if (process.env.SCREENSHOT_DIR) await page.screenshot({path:join(process.env.SCREENSHOT_DIR,name+".png")});
}
try {
  const page=await context.newPage();
  const origin=new Date("2026-12-07T08:30:00Z");
  await page.clock.install({time:origin});
  await page.clock.pauseAt(new Date(+origin+1000));
  await page.goto(new URL("?view=run",base).href);
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  site.disconnect(true);
  await page.getByRole("link",{name:"آزمون یویو",exact:true}).click();
  await page.reload();
  await btn(page,"شروع آزمون").waitFor();
  await page.locator(".yoyo-launch:enabled").waitFor();
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await btn(page,"منوی ورزش").locator("use").evaluate(use=>use.getBBox().width>0), "offline menu icon must render");
  assert.equal(await page.locator(".yoyo-stats dd").first().innerText(),"0:00");
  assert.ok(await page.getByRole("link",{name:"ورود به چالش دومینوی موفقیت"}).isVisible());
  assert.ok(await page.locator(".yoyo-stats .yoyo-glyph").first().evaluate(async icon => {
    const url = getComputedStyle(icon).backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
    if (!url || !icon.getBoundingClientRect().height) return false;
    const image = new Image();
    image.src = url;
    await image.decode();
    return image.naturalWidth > 0;
  }), "offline timer artwork must render");
  for(const [w,h] of [[854,1280],[390,844],[320,568],[844,390],[1440,900]]) {
    await page.setViewportSize({width:w,height:h});
    assert.ok(await page.evaluate(()=>{
      const stats=[...document.querySelectorAll(".yoyo-stats > div")].map(e=>e.getBoundingClientRect());
      const dial=document.querySelector(".yoyo-dial").getBoundingClientRect();
      const p=document.querySelector(".yoyo-panel").getBoundingClientRect();
      const start=document.querySelector(".yoyo-launch").getBoundingClientRect();
      const menu=document.querySelector(".run-menu").getBoundingClientRect();
      const menuCentered=innerWidth>innerHeight || Math.abs(menu.x+menu.width/2-innerWidth/2)<2;
      return menuCentered && document.documentElement.scrollWidth<=innerWidth && stats.length===3 && stats[0].right<=stats[1].left+1 &&
        stats[1].right<=stats[2].left+1 && dial.bottom<=stats[0].top+1 && dial.x>=p.x && start.right<=dial.right+1;
    }),"Sports panel geometry "+w);
    await capture(page,"yoyo-"+w+"x"+h);
  }
  await page.setViewportSize({width:390,height:844});
  await btn(page,"شروع آزمون").click();
  await page.getByRole("dialog",{name:"راهنمای آزمون یویو"}).waitFor();
  await capture(page,"yoyo-rules");
  await btn(page,"شروع با بوق").click();
  await page.locator(".yoyo-stop:enabled").waitFor();
  const start=(await snapshot(page)).active.startedAt;
  async function advanceTime(delta) {
    for(let n=0;n<delta;n+=2000) {
      await page.clock.runFor(Math.min(2000,delta-n));
      await snapshot(page);
    }
  }
  assert.equal(await btn(page,"تأیید رسیدن به خط").isDisabled(),true);
  await advanceTime(15000);
  await btn(page,"تأیید رسیدن به خط").click();
  await btn(page,"رفت‌وبرگشت ثبت شد").waitFor();
  assert.ok(await btn(page,"رفت‌وبرگشت ثبت شد").isDisabled());
  await capture(page,"yoyo-confirmed");
  assert.equal((await snapshot(page)).active.completed,1);
  // A second tab reads the same result and cannot start, confirm or stop the owner's test.
  const other=await context.newPage();
  await other.clock.install({time:new Date(start+15000)});
  await other.goto(new URL("?view=yoyo",base).href);
  await other.getByText("آزمون در پنجرهٔ دیگری در حال اجراست.").waitFor();
  assert.equal(await btn(other,"پایان آزمون").isDisabled(),true);
  await btn(page,"پایان آزمون").click();
  await page.locator(".yoyo-result").waitFor();
  await other.locator(".yoyo-result").waitFor();
  assert.equal((await snapshot(page)).results,1);
  await page.reload();
  await page.getByText(/پایان به انتخاب شما.*۴۰ متر/).waitFor();
  await btn(page,"شروع آزمون").click(); await btn(page,"شروع با بوق").click();
  await page.locator(".yoyo-stop:enabled").waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
  await page.getByText(/قطع آزمون با خروج/).waitFor();
  const end=await snapshot(page);
  assert.equal(end.results,2); assert.equal(end.last.completed,0); assert.equal(end.active,null);
  assert.deepEqual(errors,[]);
  console.log("Passed offline guest entry, reference-size and narrow/landscape geometry, timed confirmation, cross-tab ownership, history and interruption.");
} finally { site.close(); await browser.close(); }
