import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.argv[2] || "http://127.0.0.1:4383/";
const out = resolve(".local/qa/remaining");
await mkdir(out, { recursive: true });
const pages = [
  [24, "companions", "همنورد من"],
  [53, "records&scope=mine", "رکوردهای من"],
  [54, "records&scope=friends", "رکوردهای دوستان"],
  [55, "records&scope=iran", "رکوردهای ملی ایران"],
  [56, "records&scope=world", "رکوردهای جهانی"],
];
const remote = base.startsWith("https://");
for (const engine of process.env.WEBKIT ? [webkit] : [chromium]) {
  const browser = await engine.launch({
    headless: true,
    ...(engine === chromium && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.setDefaultTimeout(remote ? 30000 : 20000);
    async function check(width) {
      await page.waitForFunction((w) => window.innerWidth === w, width);
      const bad = await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const images = Array.from(document.querySelectorAll("main img"));
        await Promise.all(images.map((i) => i.decode().catch(() => {})));
        const broken = images.filter((i) => !i.naturalWidth).map((i) => i.src.slice(0, 120));
        if (document.documentElement.scrollWidth > window.innerWidth + 1) broken.push("horizontal overflow");
        for (const element of document.querySelectorAll(
          ".record-highlight-copy, .record-tabs a, .record-events button, .record-name b, .record-region, .record-row time, .companion-tiles span"
        )) {
          if (element.scrollWidth > element.clientWidth + 2) broken.push("clipped: " + element.innerText);
        }
        const national = document.querySelector('[data-scope="iran"] .record-row');
        if (national) {
          const columns = [".record-position", "time", ".record-region", ".record-value", ".record-name"];
          const x = columns.map((selector) => national.querySelector(selector).getBoundingClientRect().left);
          if (x.some((position, i) => i && x[i - 1] >= position)) broken.push("national column order");
        }
        for (const element of document.querySelectorAll("main :is(a,button,select):not([hidden])")) {
          const box = element.getBoundingClientRect();
          if (box.x < -2 || box.right > window.innerWidth + 2) broken.push(element.outerHTML.slice(0, 95));
        }
        return broken;
      });
      assert.deepEqual(bad, [], page.url() + " at " + width + " " + bad);
    }
    const prefix = remote ? "live" : engine === webkit ? "webkit" : "test";
    for (const [n, view, title] of pages) {
      const w = n === 24 ? 960 : 882;
      await page.setViewportSize({ width: w, height: 1280 });
      const result = await page.goto(base + "?view=" + view, { waitUntil: "domcontentloaded" });
      assert.ok(result.ok(), result.status() + " " + page.url());
      await page.getByRole("heading", { level: 1, name: title, exact: true }).waitFor();
      await check(w);
      await page.screenshot({ path: out + "/" + prefix + n + ".png" });
      if (!remote && engine === chromium) {
        const detail = page.locator(n === 24 ? ".companion-panel" : n === 53 ? ".record-submit" :
          n === 54 ? ".record-highlight" : ".record-board");
        await detail.screenshot({ path: out + "/" + prefix + n + "-detail.png" });
      }
      for (const [width, height] of remote
        ? [[390, 844]]
        : [
            [320, 640],
            [390, 844],
            [768, 1024],
            [844, 390],
            [1440, 900],
            [1900, 1000],
          ]) {
        await page.setViewportSize({ width, height });
        await check(width);
        if (width === 390) await page.screenshot({ path: out + "/" + prefix + n + "-phone.png", fullPage: true });
      }
      console.log(prefix, n, title, "OK");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + "?view=activities", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "همنورد من", exact: true }).click();
    await page.locator(".companion-logo").waitFor();
    assert.equal(await page.locator(".companion-guide li").count(), 4);
    assert.equal(await page.locator(".companion-tiles").getByText("ورزش", { exact: true }).count(), 1);
    await page.getByRole("button", { name: "دعوت از همنورد" }).click();
    assert.match(await page.getByText("ورود به حساب", { exact: true }).getAttribute("href"), /next=companions/);
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await page.screenshot() });
    await page.locator(".companion-photo").waitFor();
    await page.getByRole("button", { name: "بازگشت به نظم شخصی" }).click();
    await page.getByRole("button", { name: "رکوردها", exact: true }).click();
    await page.locator(".record-list li").first().waitFor();
    assert.equal(await page.locator(".record-list li").count(), 4);
    await page.locator(".record-row").first().click();
    await page.locator(".record-detail").waitFor();
    await page.getByRole("button", { name: "ارسال ویدئو" }).click();
    await page.locator(".record-form").waitFor();
    await check(390);
    await page.locator('input[name="iran"]').check();
    await page.getByText("استان (اختیاری)").waitFor();
    for (const scope of ["friends", "iran", "world"]) {
      await page.locator('.record-tabs a[data-tone="' + scope + '"]').click();
      assert.equal(await page.locator(".record-row").count(), 5);
      const events = page.locator(".record-events button");
      for (let i = 0; i < 6; i++) {
        await events.nth(i).click();
        assert.equal(await events.nth(i).getAttribute("aria-pressed"), "true");
        await check(390);
      }
      await page.locator(".record-picker select").selectOption("swim");
      await page.locator(".record-row").first().click();
      assert.match(await page.locator(".record-detail").innerText(), /شنا در یک دقیقه/);
    }
    await page.locator(".al-records").click();
    await page.locator(".activity-tools").waitFor();
    assert.deepEqual(errors, []);
    console.log("DISC, invitation, local photo, tabs, 18 event selections, details, form and back OK");
    if (process.env.COMPARE) {
      for (const size of ["", "-phone"]) {
        const urls = [
          ...(size ? [] : pages.map(([n]) => "ref" + n + ".jpg")),
          ...pages.map(([n]) => prefix + n + size + ".png"),
        ];
        const width = size ? 285 : 300;
        await page.setViewportSize({ width: width * 5, height: size ? 625 : 872 });
        await page.goto("about:blank");
        const sheet = await browser.newPage({ viewport: page.viewportSize() });
        const markup =
          '<body style="margin:0;background:#010413;display:grid;grid-template-columns:repeat(5,1fr);align-content:start">' +
          urls
            .map((name) => '<img style="width:100%" src="' + pathToFileURL(resolve(out, name)).href + '">')
            .join("");
        const { writeFile } = await import("node:fs/promises");
        await writeFile(resolve(out, "compare.html"), markup);
        await sheet.goto(pathToFileURL(resolve(out, "compare.html")).href);
        await sheet.screenshot({ path: out + "/comparison" + size + ".jpg", quality: 94 });
        await sheet.close();
      }
    }
  } finally {
    await browser.close();
  }
}
