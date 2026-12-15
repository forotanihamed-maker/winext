import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = new URL(process.argv[2] ?? "http://127.0.0.1:4383/");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname));
const browser = process.env.TEST_WEBKIT === "1" ? await webkit.launch() :
  await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(15000);
  // Render the app's oscillator and gain nodes through Web Audio without using the speakers.
  await page.addInitScript(() => {
    window.AudioContext = class {
      state = "suspended";
      currentTime = 0;
      engine = new OfflineAudioContext(1, 16 * 16000, 16000);
      destination = this.engine.destination;
      constructor() {
        if (window.blockAudio) throw new Error("Audio unavailable");
        window.testAudio = this;
      }
      createOscillator() { return this.engine.createOscillator(); }
      createGain() { return this.engine.createGain(); }
      async resume() {}
      async close() { this.state = "closed"; }
    };
  });
  await page.clock.setFixedTime(new Date("2026-12-15T10:00:00Z"));
  await page.goto(new URL("?view=yoyo", base).href);
  const begin = async () => {
    await page.locator(".yoyo-launch").click();
    await page.getByRole("button", { name: "شروع با بوق" }).click();
    await page.getByText(/صدای بوق در دسترس نیست/).waitFor();
  };
  await begin();
  const cues = await page.evaluate(async () => {
    if (typeof OfflineAudioContext === "undefined") return null;
    const audio = window.testAudio;
    audio.state = "running";
    audio.onstatechange();
    audio.onstatechange(); // duplicate notifications must not double the gain
    const samples = (await audio.engine.startRendering()).getChannelData(0);
    const result = [];
    for (let i = 0; i < samples.length; i += 160) {
      const block = samples.subarray(i, i + 160);
      const peak = Math.max(...block.map(Math.abs));
      if (peak < .01) continue;
      if (result.at(-1)?.end !== i) result.push({ start: i, peak: 0, cycles: 0 });
      const cue = result.at(-1);
      cue.peak = Math.max(cue.peak, peak);
      cue.end = i + 160;
      for (let j = i; j < cue.end; j++) if (samples[j] > 0 && samples[j - 1] <= 0) cue.cycles++;
    }
    return result.map(({ start, end, peak, cycles }) => ({
      ms: start / 16, duration: (end - start) / 16, peak, hz: cycles * 16000 / (end - start),
    }));
  });
  if (cues) {
    assert.equal(cues.length, 3);
    for (const [i, [ms, hz]] of [[0, 850], [7200, 1050], [14400, 650]].entries()) {
      const cue = cues[i];
      assert.ok(Math.abs(cue.ms - ms) <= 10 && Math.abs(cue.hz - hz) < 6, JSON.stringify(cue));
      assert.ok(cue.peak > .19 && cue.peak < .25 && cue.duration >= 260 && cue.duration <= 440);
    }
    await page.getByText(/صدای بوق در دسترس نیست/).waitFor({ state: "hidden" });
    console.log("PASS rendered cues and delayed audio", cues);
  } else {
    console.log("SKIP rendering: browser lacks OfflineAudioContext");
    assert.ok(await page.locator(".yoyo-cue").isVisible());
  }
  await page.locator(".yoyo-stop").click();
  if (cues) await page.waitForFunction(() => window.testAudio.state === "closed");
  await page.evaluate(() => { window.blockAudio = true; });
  await begin();
  assert.ok(await page.locator(".yoyo-cue").isVisible());
  await page.locator(".yoyo-stop").click();
  await page.locator(".yoyo-result").waitFor();
  console.log("PASS stop and silent fallback");
} finally {
  await browser.close();
}
