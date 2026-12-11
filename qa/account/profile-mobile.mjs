import assert from "node:assert/strict";

const rows = ["مسیر رشد", "توسعه‌دهندگان", "اطلاعات حساب", "پشتیبانی", "دعوت", "آموزش برنامه", "درباره ما"];

export async function verifyMobileProfile({ browser, device, base, setDisconnected, capture }) {
  const context = await browser.newContext({ ...device, locale: "fa-IR", reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(20000);
  const menu = page.getByRole("dialog", { name: "منوی پروفایل", exact: true });
  const editor = page.getByRole("dialog", { name: "اطلاعات حساب", exact: true });
  const card = page.getByRole("dialog", { name: "پروفایل عمومی", exact: true });
  const name = editor.getByLabel("نام کاربری");
  const displayName = "مهمان آزمون موبایل";
  try {
    const manifest = await (await context.request.get(new URL("app.webmanifest", base).href)).json();
    const launch = new URL(manifest.start_url, base);
    await page.goto(launch.href, { waitUntil:"domcontentloaded" });
    const logo = page.getByRole("button", { name: "منوی پروفایل" });
    await logo.waitFor();
    assert.ok(await page.evaluate(() => matchMedia("(pointer:coarse)").matches));
    await logo.tap();
    await menu.waitFor();
    assert.deepEqual(await menu.locator("nav .sheet-row").allTextContents(), rows);
    await capture("mobile-menu", page);
    await menu.getByRole("link", { name:"درباره ما" }).tap();
    const rules = page.getByRole("dialog", { name:"درباره ما و قوانین" });
    await rules.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => {
      const d = document.querySelector(".help-about-dialog");
      return d && d.scrollHeight <= d.clientHeight + 1;
    });
    await rules.getByRole("button", { name:"بازگشت" }).tap();
    await menu.waitFor();
    await menu.getByRole("link", { name: "اطلاعات حساب" }).tap();
    await name.fill(displayName);
    assert.ok(await name.evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 16));
    assert.ok(await name.evaluate(el => el.getBoundingClientRect().height >= 44));
    await name.blur();
    await capture("mobile-details", page);

    const portrait = page.viewportSize();
    await page.setViewportSize({ width: portrait.height, height: portrait.width });
    assert.equal(await name.inputValue(), displayName);
    await page.waitForFunction(() => {
      const first = document.querySelector(".identity-fields").getBoundingClientRect();
      const second = document.querySelector(".contact-fields").getBoundingClientRect();
      const panel = document.querySelector(".person-dialog").getBoundingClientRect();
      const avatar = document.querySelector(".person-photo-picker .person-avatar").getBoundingClientRect();
      const picker = document.querySelector(".person-photo-picker .person-action").getBoundingClientRect();
      const fields = document.querySelector(".name-locale").getBoundingClientRect();
      return panel.top >= 0 && panel.bottom <= innerHeight + 1 && panel.width > innerWidth * .85
        && Math.abs(first.top - second.top) < 3 && (first.right <= second.left || second.right <= first.left)
        && Math.max(avatar.right, picker.right) <= fields.left + 1;
    });
    assert.ok(await editor.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await capture("mobile-landscape-details", page);
    await page.setViewportSize(portrait);

    // Reproduce a keyboard viewport smaller than the fixed layout, including its pan offset.
    await page.evaluate(() => {
      Object.defineProperties(visualViewport, {
        height: { configurable: true, value: 310 }, offsetTop: { configurable: true, value: 24 }
      });
      visualViewport.dispatchEvent(new Event("resize"));
    });
    await page.waitForFunction(() => {
      const r = document.querySelector(".screen-details").getBoundingClientRect();
      return r.top >= visualViewport.offsetTop && r.bottom <= visualViewport.offsetTop + visualViewport.height + 1;
    });
    const bounds = await editor.boundingBox();
    assert.ok(bounds.y >= 24 && bounds.y + bounds.height <= 335, JSON.stringify(bounds));
    const email = editor.getByLabel("ایمیل (اختیاری)");
    await email.fill("mobile@example.invalid");
    await editor.getByRole("button", { name: "ذخیره تغییرات" }).tap();
    await editor.getByRole("status").waitFor();
    await page.evaluate(() => {
      delete visualViewport.height;
      delete visualViewport.offsetTop;
      visualViewport.dispatchEvent(new Event("resize"));
    });
    await page.goBack();
    await menu.waitFor();
    await menu.getByRole("link", { name: "مشاهدهٔ پروفایل عمومی" }).tap();
    await card.getByRole("heading", { name: displayName }).waitFor();
    assert.doesNotMatch(await card.innerText(), /mobile@example/);
    await capture("mobile-public", page);
    await page.goBack();
    await menu.getByRole("link", { name: "دعوت", exact: true }).tap();
    const invite = page.getByRole("dialog", { name: "دعوت از دوستان" });
    await invite.getByRole("img", { name: "کد QR همین لینک دعوت" }).waitFor();
    await invite.getByText("با هم قوی‌تر می‌شیم…", { exact:true }).waitFor();
    await capture("mobile-invite", page);
    await page.goBack();
    await menu.waitFor();
    await page.setViewportSize({ width: portrait.height, height: portrait.width });
    const links = await menu.locator(".sheet-row").evaluateAll(items => items.map(el => {
      const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, h: r.height };
    }));
    assert.ok(links.every((item, index) => item.h >= 44 && (!index || (item.y >= links[index-1].y + links[index-1].h - 1 && Math.abs(links[index-1].x - item.x) < 1))));
    await page.goBack();
    await logo.waitFor();
    assert.equal(page.url(), launch.href);

    // Follow the installed app's existing offline start (the activity hub) into the same drawer.
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    setDisconnected(true);
    await page.goto(launch.href);
    await page.getByRole("button", { name: "منو", exact: true }).tap();
    await menu.getByRole("link", { name: "مشاهدهٔ پروفایل عمومی" }).tap();
    await card.getByRole("heading", { name: displayName }).waitFor();
    launch.searchParams.set("menu", "profile");
    await page.goto(launch.href);
    await menu.waitFor();
    await menu.getByRole("link", { name: "اطلاعات حساب" }).tap();
    assert.equal(await name.inputValue(), displayName);
    await editor.getByRole("button", { name: "بستن" }).tap();
    await menu.getByRole("button", { name: "بستن" }).tap();
    await logo.waitFor();
    await logo.locator("img").evaluate(img => img.decode());
    await page.locator(".onboard-hero").evaluate(img => img.decode());
    assert.deepEqual(errors, []);
  } finally {
    setDisconnected(false);
    await context.close();
  }
}
