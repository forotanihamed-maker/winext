import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = new URL(process.argv[2] ?? "http://127.0.0.1:4371/");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw Error("Use a local build.");
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: "chrome" });

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const paths = page.getByRole("navigation", { name: "مسیرها و اهداف" });
  const goals = paths.getByRole("link", { name: "اهداف", exact: true });
  await page.goto(base.href);
  await goals.waitFor();
  assert.deepEqual(await paths.locator(":scope > *").allInnerTexts(),
    ["رشد ذهنی", "نظم شخصی", "آرامش درونی", "ورزش", "اهداف"]);
  for (const [name, view] of [["رشد ذهنی", "mind"], ["آرامش درونی", "calm"], ["ورزش", "run"], ["نظم شخصی", "routines"]]) {
    assert.equal(await paths.getByRole("link", { name, exact: true }).getAttribute("href"), "?view=" + view);
  }
  assert.equal(await page.locator(".dock-link", {hasText:"نظم شخصی"}).getAttribute("href"), "?view=activities");
  assert.equal(await page.locator(".dock-link", {hasText:"پیشرفت"}).getAttribute("href"), "?view=progress");

  const rank = page.getByRole("link",{name:"سطح‌ها",exact:true});
  const fold = page.getByRole("button",{name:"بستن سطح‌ها"});
  const homeUrl = page.url();
  await rank.click();
  await fold.waitFor();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector(".rank-button svg")).transform.startsWith("matrix(-1, 0, 0, -1"));
  assert.equal(await fold.getAttribute("aria-expanded"),"true");
  await page.getByText("سطح آماده تغییر",{exact:true}).scrollIntoViewIfNeeded();
  await fold.click();
  await page.waitForURL(homeUrl);
  await page.getByRole("link",{name:"حساب ویژه",exact:true}).click();
  const offerUrl = page.url();
  await page.locator(".athlete-offer img").waitFor();
  assert.equal(await page.locator(".membership-hero p").innerText(), "داخل ۲ ماه\nبه اندازه یک سال رشد کن!");
  assert.deepEqual(await page.locator(".membership-tier h3").allTextContents(), ["اشتراک پرو+", "اشتراک پرو", "اشتراک عادی"]);
  for (const tier of ["plus", "pro", "free"]) assert.equal(await page.locator(".tier-" + tier + " li").count(), 4);
  await page.locator(".tier-pro").getByText("ورود به ۴ چالش در ماه", {exact:true}).waitFor();
  await rank.click();
  await fold.waitFor();
  await page.keyboard.press("Escape");
  await page.waitForURL(offerUrl);
  await page.getByRole("button", {name:"بازگشت",exact:true}).click();
  await page.waitForURL(homeUrl);

  const globe = page.getByRole("button", { name: "نمایش مرز نورانی ایران و نام دریاها و تنگهٔ هرمز" });
  assert.equal(await globe.getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator(".sea-labels, .iran-halo").count(),0);
  await globe.click();
  for (const [width, height] of [[610, 1208], [1148, 1920], [1900, 1080], [844, 390], [568, 320], [320, 568], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const check = await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const header = rect(".app-header");
      const button = rect(".dock-main");
      const side = rect(".dock-link");
      const mapGap = button.top - rect(".premium-card").bottom;
      const letter = rect(".dock-letter path");
      return {
        dockFits: mapGap >= -1 && (innerWidth > innerHeight || (
          mapGap <= 4 && side.top > button.top + 6 && side.bottom < button.bottom &&
          side.width > button.width * 1.5
        )),
        centered: letter.width > 0 && letter.height > 0 &&
          (Math.abs(letter.left + letter.width / 2 - button.left - button.width / 2) < 1 &&
           Math.abs(letter.top + letter.height / 2 - button.top - button.height / 2) < 1),
        gap: rect(".home-portrait").left - rect(".pathway-list").right,
        headerFits: [...document.querySelectorAll(".app-header .icon-button")].every(button => {
          const box = button.getBoundingClientRect();
          return box.top >= header.top && box.bottom <= header.bottom;
        }),
        inBounds: document.documentElement.scrollWidth <= innerWidth &&
          rect(".dock").bottom <= innerHeight + 1 && rect(".sea-labels").bottom < rect(".premium-card").bottom,
      };
    });
    assert.ok(check.dockFits && check.centered && check.gap > 0 && check.headerFits && check.inBounds, JSON.stringify({ width, height, check }));
  }
  assert.equal(await page.locator(".home-bubble").count(), 4);
  assert.equal(await goals.evaluate(el => el.classList.contains("home-bubble")), true);
  assert.equal(await page.locator(".dock .home-bubble").count(), 3);
  assert.equal(await globe.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".sea-labels text").count(), 4);
  const effects = () => globe.evaluate(button => button.getAnimations({ subtree: true }).map(a => a.animationName));
  const active = await effects();
  assert.ok(active.includes("globe-horizon") && active.includes("trace-iran") && active.filter(name => name === "globe-spark").length > 1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.deepEqual(await effects(), []);
  await globe.click();
  assert.equal(await page.locator(".iran-halo, .sea-labels").count(),0);

  await page.getByRole("button", { name: "منو", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "منوی پروفایل" });
  assert.deepEqual(await menu.locator(".sheet-row").allTextContents(), [
    "مسیر رشد", "توسعه‌دهندگان", "اطلاعات حساب", "پشتیبانی", "دعوت", "آموزش برنامه", "درباره ما",
  ]);
  assert.equal(await menu.getByRole("link", { name: "مشاهدهٔ پروفایل عمومی" }).count(), 1);
  await page.keyboard.press("Escape");

  const flag = page.locator(".level-flag bdi");
  assert.equal(await flag.innerText(), "50%");
  for (const [level, text] of [[70, "70%"], [13, "13%"], [1, "1%"], [999, "50%"]]) {
    await page.evaluate(value => localStorage.setItem("winext-preview", JSON.stringify({ levelPercent: value })), level);
    await page.reload();
    assert.equal(await flag.innerText(), text);
  }

  await page.locator(".home-portrait").click();
  await page.getByRole("dialog",{name:"پروفایل عمومی"}).waitFor();
  await page.keyboard.press("Escape");
  await goals.click();
  const presets=page.locator(".annual-options button");
  assert.equal(await presets.count(),8);
  for(let i=0;i<6;i++) await presets.nth(i).click();
  await presets.nth(6).click();
  assert.equal(await page.locator('.annual-options [aria-pressed="true"]').count(),6);
  await page.getByRole("button",{name:"افزودن هدف به اهداف ۱ ماهه"}).click();
  const dialog=page.getByRole("dialog",{name:"اهداف ۱ ماهه"});
  const save=dialog.getByRole("button",{name:"ذخیرهٔ هدف"});
  assert.equal(await save.isDisabled(),true);
  await dialog.getByLabel("عنوان هدف").fill("هدف آزمایشی خانه");
  await dialog.getByLabel("عکس هدف").setInputFiles(fileURLToPath(new URL("../../web/src/assets/planner/book.webp",import.meta.url)));
  await dialog.getByRole("img",{name:"عکس هدف"}).waitFor();
  await save.click(); await dialog.waitFor({state:"hidden"});
  await page.reload();
  const saved=page.getByRole("button",{name:"هدف آزمایشی خانه",exact:true});
  await saved.waitFor(); assert.match(await saved.locator("img").getAttribute("src"),/^data:image\/jpeg/);
  assert.equal(await page.locator('.annual-options [aria-pressed="true"]').count(),6);
  await page.locator(".dock-link",{hasText:"نظم شخصی"}).click();
  await page.getByRole("link",{name:"باز کردن وینر"}).click();
  await page.locator(".goal-row",{hasText:"هدف آزمایشی خانه"}).waitFor();
  assert.deepEqual(errors, []);
  console.log("Passed home navigation, photo clearance, level flags, map controls, reduced motion and goal persistence.");
} finally {
  await browser.close();
}
