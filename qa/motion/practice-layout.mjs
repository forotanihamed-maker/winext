// Run against a local build. The test only needs a browser and the rendered workout DOM.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4382/practice.html");
if (!["localhost","127.0.0.1"].includes(url.hostname)) throw Error("Use a local practice URL.");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.goto(url.href);
  await page.evaluate(() => {
    document.body.classList.add("running");
    document.querySelector("#pushup-panel").hidden = false;
    document.querySelector("#pushup-count").textContent = "۱۲";
    document.querySelector("#pushup-cue").textContent = "به وضعیت بالای شنا برگردید.";
    document.querySelector("#start").disabled = true;
    document.querySelector("#stop").disabled = false;
  });
  for (const [width,height,quarter] of [[853,384,0],[640,320,0],[384,714,1],[384,714,-1]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(q => {
      if (q) document.body.dataset.cameraQuarter = String(q);
      else delete document.body.dataset.cameraQuarter;
    },quarter);
    const geometry = await page.evaluate(() => {
      const stage = document.querySelector(".stage");
      const frame = stage.getBoundingClientRect();
      const controls = document.querySelector(".workout-controls");
      const others = [controls, document.querySelector("#stop"), document.querySelector("#pushup-count")];
      return {
        separate: others.every(element => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && box.height > 0 &&
            (frame.right <= box.left || frame.left >= box.right || frame.bottom <= box.top || frame.top >= box.bottom);
        }),
        clipped: getComputedStyle(stage).overflow === "hidden",
        fits: controls.scrollWidth <= controls.clientWidth + 1,
        grid: getComputedStyle(document.querySelector(".workout-view")).display
      };
    });
    assert.deepEqual(geometry,{separate:true,clipped:true,fits:true,grid:"grid"},String([width,height,quarter]));
  }
  console.log("4 landscape workout layouts passed.");
} finally {
  await browser.close();
}
