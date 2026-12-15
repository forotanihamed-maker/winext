import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { offlineOrigin } from "../offline-origin.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const site = await offlineOrigin(process.argv[2] ?? "http://127.0.0.1:4371/");
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }
);
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(30000);
  const errors = [],
    api = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) api.push(r.url());
  });
  const link = (name) => page.getByRole("link", { name, exact: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const field = (name) => page.getByLabel(name, { exact: true });
  const go = async (q) => {
    await page.goto(new URL("?view=progress" + q, site.base).href);
  };
  const noOverflow = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), page.url());
  await page.goto(site.base.href);
  await link("پیشرفت").click();
  await link("شروع چالش دومینوی موفقیت!").waitFor();
  await button("علاقه‌مندی دومینوی موفقیت!").click();
  await page.waitForSelector(".ph-favorite[aria-pressed=true]");
  await link("علاقه‌مندی‌ها").click();
  await page.reload();
  await link("شروع چالش دومینوی موفقیت!").click();
  await page.getByRole("dialog", { name: "معرفی چالش" }).waitFor();
  assert.ok(await button("بزن بریم").isDisabled());
  await page.getByRole("link", { name: "دعوت کردن" }).first().click();
  await page.getByRole("dialog", { name: /دعوت/ }).waitFor();
  await page.goBack();
  await link("مشاهدهٔ نمونهٔ روز اول").click();
  const firstDay = page.url();
  await button("افتخارات و عملکرد").click();
  const week = page.getByRole("list", { name: "هفت روز اخیر شما" });
  await week.waitFor();
  assert.equal(await week.locator("li").count(), 7);
  await button("دریافت فایل").click();
  await page.getByText(/پس از ۷ روز متوالی/).waitFor();
  await field("انتخاب عکس").setInputFiles(fileURLToPath(new URL("../../web/public/assets/mark.svg", import.meta.url)));
  await page.locator('.honors-art[data-photo="true"]').waitFor();
  await page.reload();
  await page.locator('.honors-art[data-photo="true"]').waitFor();
  await button("بستن").click();
  await page.waitForURL(firstDay);
  await go("");
  await field("جست‌وجو در پیشرفت").fill("@parsa");
  await link("@parsa پروفایل نمونه").click();
  await page.getByRole("dialog", { name: "پروفایل عمومی" }).waitFor();
  await button("بستن").click();
  await go("");
  await link("ایجاد چالش یا دوئل").click();
  await button("ایجاد چالش خصوصی").click();
  await field("هدف من").fill("کار روزانه من");
  await field("قوانین و شرایط").fill("هر روز یک قدم");
  await page.getByRole("status").filter({ hasText: "پیش‌نویس روی این دستگاه ذخیره شد." }).waitFor();
  await field("لوگوی چالش (اختیاری)").setInputFiles(fileURLToPath(new URL("../../web/public/assets/mark.svg", import.meta.url)));
  await page.locator(".ph-file-preview img").waitFor();
  await page.reload();
  assert.equal(await field("هدف من").inputValue(), "کار روزانه من");
  assert.equal(await field("قوانین و شرایط").inputValue(), "هر روز یک قدم");
  await button("تأیید و ساخت چالش شخصی").click();
  await button("افزودن کار").click();
  await field("نام کار").fill("نوشیدن آب");
  await button("ثبت کار").click();
  await page.getByRole("checkbox", { name: "نوشیدن آب" }).check();
  await button("ثبت چک‌لیست").click();
  await button("چک‌لیست ثبت شد").waitFor();
  await button("افتخارات و عملکرد").click();
  await page.locator('.honors-art[data-photo="false"]').waitFor();
  await week.locator('li:last-child[data-done="true"]').waitFor();
  assert.equal(await week.locator('li[data-done="true"]').count(), 1);
  await page.keyboard.press("Escape");
  await button("چک‌لیست ثبت شد").waitFor();
  await page.reload();
  assert.ok(await page.getByRole("checkbox", { name: "نوشیدن آب" }).isChecked());
  await link("مشاهدهٔ روز بعد").click();
  assert.equal(await page.getByRole("checkbox", { name: "نوشیدن آب" }).count(), 0);
  await page.goto(new URL("?view=personal", site.base).href);
  await link("کار روزانه من").click();
  await button("چک‌لیست ثبت شد").waitFor();
  const discPosition = () => page.evaluate(async () => {
    await document.fonts.ready;
    return [document.querySelector(".activity-challenges").clientHeight, document.querySelector(".activity-letters").offsetTop];
  });
  await page.goto(new URL("?view=activities&day=2000-01-01", site.base).href);
  await page.locator(".activity-challenges").waitFor();
  assert.equal(await page.locator(".activity-challenges").locator("img, a, button").count(), 0);
  const emptyPosition = await discPosition();
  assert.ok(emptyPosition[0] > 80);
  await page.goto(new URL("?view=activities", site.base).href);
  const challengeCard = page.getByRole("navigation", {name:"چالش‌های من"}).getByRole("link", {name:"کار روزانه من"});
  const savedLogo = challengeCard.locator("img");
  await savedLogo.waitFor();
  assert.match(await savedLogo.getAttribute("src"), /^blob:/);
  await savedLogo.evaluate(image => image.decode());
  assert.deepEqual(await discPosition(), emptyPosition);
  assert.equal(await page.getByRole("navigation", {name:"کنترل‌های اصلی"}).getByRole("link").count(), 3);
  await challengeCard.click();
  await button("چک‌لیست ثبت شد").waitFor();
  await go("");
  await link("ایجاد چالش یا دوئل").click();
  await page.getByRole("button", { name: /ایجاد چالش عمومی/ }).click();
  await field("عنوان چالش").fill("تمرین عمومی");
  await field("تعداد روز").fill("400");
  await link("هفتهٔ بعد").click();
  await link("روز ۸").waitFor();
  await link("هفتهٔ قبل").click();
  await button("درخواست لوگو").click();
  await link("روز ۱").click();
  await field("نام جلسه").fill("آشنایی با حرکت");
  await field("نام تمرین").fill("تمرین صبح");
  await button("ویدئو").click();
  await field("تعداد تمرین").selectOption("2");
  await button("افزودن تمرین").click();
  await page.getByText("تمرین صبح · ۲ ویدئو").waitFor();
  await button("تأیید و ادامه").click();
  await button("آماده‌سازی برای ارسال به پشتیبانی").click();
  await page.getByText("ویدئوی معرفی چالش را انتخاب کنید.", { exact: true }).waitFor();
  const clip = fileURLToPath(new URL("../motion/clips/plank-hold.mp4", import.meta.url));
  await field("انتخاب ویدئوی معرفی (حداکثر ۲ دقیقه)").setInputFiles(clip);
  await page.locator(".ph-file-preview video").waitFor();
  await link("روز ۱").click();
  await field("انتخاب ویدئوی جلسه (حداکثر ۱۵ دقیقه)").setInputFiles(clip);
  await page.locator(".ph-file-preview video").waitFor();
  await button("تأیید و ادامه").click();
  await button("آماده‌سازی برای ارسال به پشتیبانی").click();
  await page.getByRole("heading", { name: "تمرین عمومی" }).waitFor();
  const dashboardUrl = page.url();
  assert.deepEqual(await page.locator(".coach-stats dd").allTextContents(), ["—","—","—","—"]);
  await button("مشاهده همه").click();
  await field("جست‌وجوی عضو با شناسه").fill("invalid");
  await button("جست‌وجوی عضو").click();
  await page.getByText("شناسهٔ کامل عضو را وارد کنید.").waitFor();
  await button("بستن").click();
  const manage = page.locator(".coach-manage button");
  await manage.first().click();
  await field("پیش‌نویس پیام").fill("برنامهٔ امروز");
  await button("ذخیرهٔ پیش‌نویس").click();
  await page.getByRole("dialog").waitFor({state:"hidden"});
  await page.reload();
  await manage.first().click();
  assert.equal(await field("پیش‌نویس پیام").inputValue(), "برنامهٔ امروز");
  await button("بستن").click();
  await manage.nth(1).click();
  await link("مشاهدهٔ صفحهٔ روز اول").click();
  await button("تمرین صبح ۱").click();
  await field("انتخاب ویدئوی تمرین").setInputFiles(clip);
  await page.locator(".ph-file-preview video").waitFor();
  await button("افتخارات و عملکرد").click();
  await week.locator('li:last-child[data-done="true"]').waitFor();
  await button("بستن").click();
  await button("تمرین صبح ۱").waitFor();
  await page.goto(new URL("?view=activities", site.base).href);
  await page.getByRole("navigation", {name:"چالش‌های من"}).getByRole("link", {name:"تمرین عمومی"}).click();
  await page.waitForURL(dashboardUrl);
  await page.locator(".coach-dash").waitFor();
  await go("&screen=intro&item=morning");
  await button("بزن بریم").click();
  await page.getByRole("heading", { name: "آموزش روز ۱" }).waitFor();
  await page.goto(new URL("?view=personal", site.base).href);
  await link("باشگاه ۵ صبحی‌ها").click();
  await page.getByRole("heading", { name: "آموزش روز ۱" }).waitFor();
  await link("رشد ذهنی").click();
  await link("عکس یادگاری").click();
  await field("انتخاب عکس").waitFor();
  await go("&tab=duel");
  await link("ایجاد چالش یا دوئل").click();
  await link("ایجاد دوئل").click();
  await button("پلانک").click();
  await button("۲").click();
  await field("زمان برگزاری دوئل").fill("10:30");
  await button("آماده‌سازی دوئل").click();
  await link("ادامه و ثبت با حساب").waitFor();
  assert.match(
    await link("ادامه و ثبت با حساب").getAttribute("href"),
    /exercise=plank&rounds=2&time=10%3A30/
  );
  assert.match(await link("تمرین با دوربین").getAttribute("href"), /exercise=plank/);
  await go("&tab=duel");
  await link("پلانک، مشاهده و آمادگی").click();
  await page.getByRole("dialog",{name:"آماده‌سازی دوئل"}).waitFor();
  assert.equal(await link("نظرات").count(),0);
  await button("بستن").click();
  await link("شنا سوئدی، دوئل فعال").click();
  await link("سوابق دوئل").click();
  await link("نظرات").click();
  await button("آرش").click();
  await button("نوشتن نظر").click();
  await field("متن نظر").fill("تمرین خوب بود");
  await button("ذخیرهٔ نظر روی دستگاه").click();
  await page.getByRole("listitem").getByText("تمرین خوب بود").waitFor();
  await page.reload();
  await page.getByRole("listitem").getByText("تمرین خوب بود").waitFor();
  assert.equal(await button("آرش").getAttribute("aria-pressed"), "true");
  await go("&tab=store");
  await link("مشاهدهٔ محصول").click();
  assert.ok(await button("خرید محصول").isDisabled());
  await button("بستن").click();
  await link("حرفه‌ای‌ها").click();
  await link("برگزارکنندگان").click();
  await page.getByText("Yousef Abedi").waitFor();
  await link("تالار افتخار").click();
  assert.equal(await page.locator(".ph-medals a").count(), 12);
  await page.locator(".ph-medals a").first().click();
  await button("بستن").click();
  await link("افتخارات من").click();
  await link("افتخارات و عملکرد").waitFor();
  await go("&tab=duel");
  const duelTabUrl = page.url();
  await button("صندوق پیام‌ها").click();
  await page.getByRole("dialog", { name: "صندوق پیام‌ها" }).waitFor();
  await page.keyboard.press("Escape");
  await link("سطح‌ها").click();
  assert.deepEqual(await page.locator(".level-percent").allTextContents(), ["1%", "13%", "50%", "70%"]);
  for (const [index,target] of [3000,1500,750,250].entries()) {
    const balances=await page.locator(".level-card").nth(index).locator(".level-domain span").allTextContents();
    assert.deepEqual(balances, Array(4).fill("0 / "+target));
  }
  await page.getByText("سطح آماده تغییر",{exact:true}).waitFor();
  await button("بستن سطح‌ها").click();
  await page.waitForURL(duelTabUrl);
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [390, 844],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    for (const q of [
      "",
      "&tab=duel",
      "&screen=pros&section=hall",
      "&screen=day&item=morning",
      "&screen=product&item=skin",
      "&screen=levels",
    ]) {
      await go(q);
      await page.locator(".ph-wrap > header").waitFor();
      await noOverflow();
    }
  }
  await go("");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  site.disconnect(true);
  await page.reload();
  await link("شروع چالش دومینوی موفقیت!").waitFor();
  await link("علاقه‌مندی‌ها").click();
  await link("شروع چالش دومینوی موفقیت!").waitFor();
  await go("&screen=day&item=morning");
  await link("مشاهدهٔ روز بعد").click();
  await page.getByRole("heading", { name: "آموزش روز ۲" }).waitFor();
  assert.ok(await page.locator(".ph-day-head img").evaluate((img) => img.complete && img.naturalWidth > 0));
  const secondDay = page.url();
  await button("افتخارات و عملکرد").click();
  await week.waitFor();
  const markDays = async (count) => {
    await page.evaluate(async (n) => {
      const dates = Array.from(document.querySelectorAll(".honors-week time"), el => el.dateTime);
      await new Promise((resolve, reject) => {
        const request = indexedDB.open("winext-personal", 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("entries", "readwrite");
          for (const date of dates.slice(0, n)) {
            tx.objectStore("entries").put({ kind:"routine", key:"routine:" + date + ":morning", text:"صبح", done:true });
          }
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => reject(tx.error);
        };
      });
    }, count);
    await page.reload();
    await page.waitForFunction(n => document.querySelectorAll('.honors-week [data-done="true"]').length === n, count);
  };
  await markDays(6);
  assert.equal(await link("دریافت فایل").count(), 0);
  await markDays(7);
  const [medal] = await Promise.all([page.waitForEvent("download"), link("دریافت فایل").click()]);
  assert.equal(medal.suggestedFilename(), "winext-medal.webp");
  assert.equal(await medal.failure(), null);
  await button("بستن").click();
  await page.waitForURL(secondDay);
  assert.deepEqual(errors, []);
  assert.deepEqual(api, []);
  site.disconnect(false);
  const memberId = "8b6dc527-807e-4cfd-a622-f6c2b9ba97ef";
  await page.route("**/api/coach/users/" + memberId, (route) =>
    route.fulfill({ json: { id: memberId, displayName: "عضو آزمون" } })
  );
  await go("&screen=coach&item=morning");
  await button("مشاهده همه").click();
  await field("جست‌وجوی عضو با شناسه").fill(memberId);
  await button("جست‌وجوی عضو").click();
  await page.getByText("عضو آزمون", { exact: true }).waitFor();
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 401, json: { error: "unauthenticated" } })
  );
  const options = "&new=1&exercise=squat&rounds=3&time=18%3A15&from=progress";
  await page.goto(new URL("?view=duels" + options, site.base).href);
  const signIn = link("ورود به حساب");
  await signIn.waitFor();
  assert.equal(new URL(await signIn.getAttribute("href"), site.base).searchParams.get("exercise"), "squat");
  assert.equal(await button("اسکات").getAttribute("aria-pressed"), "true");
  assert.equal(await button("۳").getAttribute("aria-pressed"), "true");
  assert.equal(await field("زمان برگزاری دوئل").inputValue(), "18:15");
  assert.deepEqual(errors, []);
  console.log(
    "Progress home entry, favorites, search, private challenges, planner, public draft, sessions, invitations, duel, store, rankings, levels, four viewports and offline navigation passed."
  );
} finally {
  await browser.close();
  site.close();
}
