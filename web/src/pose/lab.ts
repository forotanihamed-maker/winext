import "./lab.css";
import { PoseLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";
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
type MotionJudge = PushupJudge | SquatJudge | PlankJudge;
const seconds = (ms: number) => (Math.floor(ms/100)/10).toLocaleString("fa-IR");
let controller: AbortController | undefined;
let download: string | undefined;
function draw(poses: NormalizedLandmark[][]) {
  const ctx = overlay.getContext("2d")!;
  const w = overlay.width, h = overlay.height;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "#69ffb0"; ctx.lineWidth = 2; ctx.fillStyle = "#fff";
  for (const pose of poses) {
    ctx.beginPath();
    for (const edge of PoseLandmarker.POSE_CONNECTIONS) {
      const a = pose[edge.start], b = pose[edge.end];
      if (a.visibility < 0.6 || b.visibility < 0.6) continue;
      ctx.moveTo(a.x*w, a.y*h); ctx.lineTo(b.x*w, b.y*h);
    }
    ctx.stroke();
    for (const p of pose) if (p.visibility >= 0.6) ctx.fillRect(p.x*w-2,p.y*h-2,4,4);
  }
}
function sample(model: PoseLandmarker, fps: number, camera: boolean, signal: AbortSignal, judge?: MotionJudge, liveSet = false, startPaused = false) {
  return new Promise<{ samples: number; detected: number; visibleCore: number; multiple: number; p50Ms: number; p95Ms: number; actualHz: number; elapsedMs: number }>((resolve,reject) => {
    const times: number[] = [];
    let detected = 0, core = 0, multiple = 0, next = -1, callback = 0;
    const began = performance.now();
    const clean = () => {
      clearTimeout(timer);
      video.cancelVideoFrameCallback(callback);
      video.removeEventListener("ended", finish);
      video.removeEventListener("error", failure);
      signal.removeEventListener("abort", cancel);
    };
    const finish = () => {
      clean();
      if (!times.length) return reject(new Error("فریمی تحلیل نشد."));
      times.sort((a,b) => a-b);
      const percentile = (q: number) => +times[Math.ceil(times.length*q)-1].toFixed(2);
      const elapsedMs = Math.round(performance.now()-began);
      resolve({ samples: times.length, detected, visibleCore: core, multiple, p50Ms: percentile(.5),
        p95Ms: percentile(.95), actualHz: +(times.length*1000/elapsedMs).toFixed(2), elapsedMs });
    };
    const failure = () => { clean(); reject(new Error("خواندن فریم ویدئو متوقف شد.")); };
    const cancel = () => {
      if (liveSet && times.length) finish();
      else { clean(); reject(new DOMException("متوقف شد", "AbortError")); }
    };
    const timer = liveSet ? undefined : setTimeout(camera ? finish : failure, camera ? 30000 : Math.max(15000, video.duration*2500));
    function analyze(ms: number) {
      const t = performance.now();
      const result = model.detectForVideo(video, ms);
      times.push(performance.now()-t);
      if (result.landmarks.length) detected++;
      if (result.landmarks.length > 1) multiple++;
      if (result.landmarks.some(p => [11,12,23,24].every(i => p[i].visibility >= .6))) core++;
      if (judge) {
        judge.update(ms,result.landmarks,result.worldLandmarks,video.videoWidth,video.videoHeight);
        displayJudge(judge);
      }
      draw(result.landmarks);
      el("metrics").textContent = (camera ? "وضوح دوربین " + video.videoWidth + "×" + video.videoHeight + " · " : "") + "فریم‌های تحلیل‌شده " + times.length + " · بدن شناسایی‌شده " + result.landmarks.length;
    }
    function frame(_: number, meta: VideoFrameCallbackMetadata) {
      try {
        const ms = meta.mediaTime*1000;
        if (next < 0) next = ms;
        if (ms + 1 >= next) {
          analyze(ms);
          next += Math.max(1, Math.floor((ms+1-next)*fps/1000)+1)*1000/fps;
        }
        callback = video.requestVideoFrameCallback(frame);
      } catch (error) { clean(); reject(error); }
    }
    video.addEventListener("ended", finish);
    video.addEventListener("error", failure);
    signal.addEventListener("abort", cancel);
    if (signal.aborted) return cancel();
    if (startPaused) {
      // Analyze the decoded first frame before the video clock advances during model warm-up.
      try { analyze(0); } catch (error) { clean(); reject(error); return; }
      next = 1000/fps;
      video.play().catch(failure);
    }
    callback = video.requestVideoFrameCallback(frame);
  });
}

async function timed<T>(operation: Promise<T>, signal: AbortSignal, timeoutMs: number, dispose?: (value:T)=>void) {
  let late = false;
  let cancel!: () => void;
  let timeout = 0;
  try {
    return await Promise.race([operation.then(value => { if (late) dispose?.(value); return value; }),
      new Promise<never>((_,reject) => {
        cancel = () => reject(new DOMException("متوقف شد", "AbortError"));
        timeout = window.setTimeout(() => reject(new Error("مهلت آماده‌سازی پایان یافت.")), timeoutMs);
        signal.addEventListener("abort",cancel,{once:true});
        if (signal.aborted) cancel();
      })]);
  } finally { late = true; clearTimeout(timeout); signal.removeEventListener("abort",cancel); }
}
const counterPanel = el("pushup-panel");
function displayJudge(judge: MotionJudge) {
  if (judge instanceof PlankJudge) {
    el("pushup-count").textContent = seconds(judge.currentMs);
    el("plank-best").textContent = "بهترین بازه: " + seconds(judge.longestMs) + " ثانیه";
  } else {
    el("pushup-count").textContent = String(judge.repTimesMs.length);
  }
  const cue = el("pushup-cue");
  if (cue.textContent !== judge.cue) cue.textContent = judge.cue;
}

async function runClip(id: string, url: string|undefined, fps: number, delegate: "CPU"|"GPU", rtc: boolean, signal: AbortSignal, exercise: string) {
  const release = (s: MediaStream) => s.getTracks().forEach(t => t.stop());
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
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("دوربین به HTTPS یا localhost نیاز دارد.");
      stream = await timed(navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:1280},height:{ideal:720}},audio:false}),signal,30000,release);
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
      judge.finish(Math.round(video.currentTime*1000));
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
    if (stream) release(stream);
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
