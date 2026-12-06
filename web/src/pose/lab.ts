import "./lab.css";
import { displayJudge, draw, openCamera, sample, seconds, timed } from "./session";
import manifest from "../../../qa/motion/cases.json";
import { PushupJudge } from "./pushup";
import { PlankJudge } from "./plank";
import { SquatJudge } from "./squat";
import { openModel } from "./model";
import { localVideoLoad } from "./loopback";

const urls = import.meta.glob<string>("../../../qa/motion/clips/*.mp4", { eager: true, import: "default", query: "?url" });
const clips = manifest.cases.map(c => ({ id: c.id, exercise: c.exercise, url: urls["../../../qa/motion/clips/" + c.id + ".mp4"] }));
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = el<HTMLVideoElement>("input");
const overlay = el<HTMLCanvasElement>("overlay");
const select = el<HTMLSelectElement>("source");
const start = el<HTMLButtonElement>("start");
const stop = el<HTMLButtonElement>("stop");
const save = el<HTMLButtonElement>("save");
const status = el("status");
for (const clip of clips) select.add(new Option(clip.id, clip.id));
let controller: AbortController | undefined;
let download: string | undefined;
const counterPanel = el("pushup-panel");
async function runClip(id: string, url: string|undefined, fps: number, delegate: "CPU"|"GPU", rtc: boolean, signal: AbortSignal, exercise: string) {
  const release = (s: MediaStream) => s.getTracks().forEach(t => t.stop());
  let camera: Awaited<ReturnType<typeof openCamera>> | undefined;
  let stream: MediaStream | undefined, videoLoad: Awaited<ReturnType<typeof localVideoLoad>> | undefined;
  const before = performance.now();
  const judge = exercise === "plank" ? new PlankJudge() : exercise === "squat" ? new SquatJudge() : exercise === "pushup" ? new PushupJudge() : undefined;
  el("plank-best").hidden = exercise !== "plank";
  el("rep-label").textContent = exercise === "plank" ? "پلانک جاری (ثانیه)" : exercise === "squat" ? "اسکات کامل" : "شنای کامل";
  counterPanel.hidden = !judge;
  if (judge) displayJudge(judge);
  const model = await timed(openModel(delegate,exercise === "pushup"),signal,90000,m => m.close());
  const modelReadyMs = Math.round(performance.now()-before);
  try {
    if (url) video.src = url;
    else {
      camera = await openCamera(signal);
      stream = camera.stream;
      video.srcObject = stream;
    }
    await timed(video.play(),signal,10000);
    if (url) video.pause();
    const width = video.videoWidth, height = video.videoHeight;
    overlay.width = width; overlay.height = height;
    if (rtc) {
      if (!stream) {
        const capture = (video as HTMLVideoElement & {captureStream?:()=>MediaStream}).captureStream;
        if (!capture) throw new Error("این مرورگر ارسال کلیپ در تماس آزمایشی را پشتیبانی نمی‌کند.");
        stream = capture.call(video);
      }
      videoLoad = await timed(localVideoLoad(stream),signal,15000,load => load.close());
    }
    const startPaused = !!url && judge instanceof PlankJudge;
    if (url) {
      video.currentTime = 0;
      if (startPaused && video.seeking) {
        await timed(new Promise<void>(resolve => video.addEventListener("seeked", () => resolve(), {once:true,signal})),signal,10000);
      }
      if (!startPaused) await timed(video.play(),signal,10000);
    }
    const stats = await sample(model,fps,!url,signal,judge,!url && !!judge,startPaused);
    if (judge instanceof PlankJudge) {
      judge.finish(url ? Math.round(video.currentTime*1000) : performance.now());
      displayJudge(judge);
    }
    const decoded = videoLoad ? await videoLoad.framesDecoded() : null;
    if (rtc && !decoded) throw new Error("در تماس آزمایشی هیچ فریمی دریافت نشد.");
    const label = manifest.cases.find(c => c.id === id)?.expected;
    const expected = label?.repTimesMs;
    const holds = label?.validIntervalsMs;
    const plank = judge instanceof PlankJudge ? {
      longestMs: judge.longestMs, wholeSeconds: Math.floor(judge.longestMs/1000),
      validIntervalsMs: judge.validIntervalsMs,
      matchesLabel: holds && label.longestMs !== undefined
        ? judge.validIntervalsMs.length === holds.length && Math.abs(judge.longestMs-label.longestMs) <= 200 &&
          holds.every(([a,b],i) => Math.abs(judge.validIntervalsMs[i][0]-a) <= 200 && Math.abs(judge.validIntervalsMs[i][1]-b) <= 200)
        : undefined
    } : undefined;
    const repJudge = judge instanceof PlankJudge ? undefined : judge;
    const matchesLabel = repJudge && expected
      ? expected.length === repJudge.repTimesMs.length && expected.every((t,i) => Math.abs(t-repJudge.repTimesMs[i]) <= 200)
      : undefined;
    const repetitions = repJudge && {count:repJudge.repTimesMs.length, repTimesMs:repJudge.repTimesMs,
      trackingBreaks:repJudge.trackingBreaks, maxFrameGapMs:repJudge.maxFrameGapMs, matchesLabel};
    return { id, width, height, modelReadyMs, ...stats, rtcDecodedFrames: decoded, plank,
      pushups: exercise === "pushup" ? repetitions : undefined,
      squats: exercise === "squat" ? repetitions : undefined };
  } finally {
    videoLoad?.close();
    if (camera) camera.close();
    else if (stream) release(stream);
    video.pause(); video.srcObject = null; video.removeAttribute("src"); video.load(); draw([]);
    model.close();
  }
}
async function battery() {
  const api = navigator as Navigator & {getBattery?:()=>Promise<{level:number;charging:boolean}>};
  try { const b = await api.getBattery?.(); return b ? {level:b.level,charging:b.charging} : null; }
  catch { return null; }
}
start.onclick = async () => {
  if (controller) return;
  controller = new AbortController();
  const {signal} = controller;
  start.disabled = true; stop.disabled = false; save.disabled = true;
  el<HTMLFieldSetElement>("settings").disabled = true;
  const selection = select.value;
  const fps = Number(el<HTMLSelectElement>("rate").value);
  const delegate = el<HTMLSelectElement>("delegate").value === "GPU" ? "GPU" : "CPU";
  const rtc = el<HTMLInputElement>("rtc").checked;
  const results: Awaited<ReturnType<typeof runClip>>[] = [];
  const started = new Date().toISOString();
  const wakeLock = await navigator.wakeLock?.request("screen").catch(() => undefined);
  const batteryStart = await battery();
  const list = el("results"); list.replaceChildren(); el("metrics").textContent = "";
  let outcome = "complete", errorMessage = "";
  try {
    if (!video.requestVideoFrameCallback) throw new Error("نسخهٔ جدید مرورگر برای دریافت فریم لازم است.");
    const liveSet = selection.endsWith("-camera");
    const exerciseSuite = selection.endsWith("-suite");
    const selectedExercise = selection.split("-")[0];
    const items = liveSet || selection === "camera" ? [{id:selection,url:undefined,exercise:selectedExercise}]
      : exerciseSuite ? clips.filter(c=>c.exercise === selectedExercise)
      : selection === "suite" ? clips : clips.filter(c => c.id === selection);
    for (const item of items) {
      signal.throwIfAborted(); status.textContent = "در حال آزمایش " + item.id;
      const row = await runClip(item.id,item.url,fps,delegate,rtc,signal,item.exercise);
      results.push(row);
      const li = document.createElement("li"); li.textContent = row.id + " · تشخیص بدن در " + row.detected + " از " + row.samples + " فریم · صدک ۹۵ زمان پردازش " + row.p95Ms + " میلی‌ثانیه";
      const reps = row.squats ?? row.pushups;
      if (reps) li.textContent = row.id + " · " + reps.count + (row.squats ? " اسکات کامل" : " شنای کامل");
      if (row.plank) li.textContent = row.id + " · بهترین پلانک " + seconds(row.plank.longestMs) + " ثانیه";
      const passed = (row.plank ?? reps)?.matchesLabel;
      if (passed !== undefined) {
        li.textContent += passed ? " · مطابق برچسب" : " · اختلاف با برچسب";
      }
      list.append(li);
    }
    status.textContent = liveSet ? "ست پایان یافت." : "آزمون پایان یافت.";
    if (exerciseSuite) {
      const passed = results.filter(r => (r.plank ?? r.squats ?? r.pushups)?.matchesLabel).length;
      status.textContent = passed + " از " + results.length + " کلیپ با برچسب مرجع مطابقت داشت.";
    }
    if (liveSet) el("pushup-cue").textContent = "";
  } catch (e) {
    outcome = signal.aborted ? "cancelled" : "failed";
    errorMessage = e instanceof Error ? e.message : String(e);
    status.textContent = signal.aborted ? "آزمون متوقف شد." : "خطا در آزمون: " + errorMessage;
  } finally {
    const report = {started, finished:new Date().toISOString(), browser:navigator.userAgent,
      model:"pose_landmarker_lite float16/1", sdk:"0.10.35", selection, fps, delegate, rtc,
      batteryStart, batteryEnd:await battery(), outcome, errorMessage, results};
    await wakeLock?.release().catch(() => {});
    if (download) URL.revokeObjectURL(download);
    download = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    controller = undefined; start.disabled = false; stop.disabled = true; save.disabled = false;
    el<HTMLFieldSetElement>("settings").disabled = false;
  }
};
stop.onclick = () => controller?.abort();
window.addEventListener("pagehide",() => controller?.abort());
save.onclick = () => { if (download) { const a = document.createElement("a"); a.href = download; a.download = "winext-pose-report.json"; a.click(); } };
