import { PoseLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import { PushupJudge } from "./pushup";
import { PlankJudge } from "./plank";
import { SquatJudge } from "./squat";
import { cameraTurns, orientPixels, sidewaysQuarter } from "./framing";
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = el<HTMLVideoElement>("input");
const overlay = el<HTMLCanvasElement>("overlay");
type MotionJudge = PushupJudge | SquatJudge | PlankJudge;
export const seconds = (ms: number) => (Math.floor(ms/100)/10).toLocaleString("fa-IR");
const selfieFix = el<HTMLInputElement>("selfie-fix");
const fixPreference = "winext.camera.invertedLandscapeSelfie";
if (selfieFix) {
  try { selfieFix.checked = localStorage.getItem(fixPreference) === "1"; } catch { /* Optional camera preference. */ }
  selfieFix.onchange = () => {
    try { localStorage.setItem(fixPreference, selfieFix.checked ? "1" : "0"); } catch { /* Applies to this session. */ }
  };
}
export async function openCamera(signal: AbortSignal, facingMode = "user") {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("برای دسترسی به دوربین، صفحه را با HTTPS یا localhost باز کنید.");
  // Keep the native field of view. Browsers deliver correctly oriented video frames.
  const constraints: MediaTrackConstraints & {resizeMode: string} = {
    facingMode: {ideal:facingMode}, width:{ideal:1280}, height:{ideal:720}, resizeMode:"none"
  };
  const release = (s: MediaStream) => s.getTracks().forEach(t => t.stop());
  const stream = await timed(navigator.mediaDevices.getUserMedia({video:constraints,audio:false}),signal,30000,release);
  return {stream, close() { release(stream); }};
}

export function draw(poses: NormalizedLandmark[][]) {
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
export function sample(model: PoseLandmarker, fps: number, camera: boolean, signal: AbortSignal, judge?: MotionJudge, liveSet = false, startPaused = false) {
  return new Promise<{ samples: number; detected: number; visibleCore: number; multiple: number; p50Ms: number; p95Ms: number; actualHz: number; elapsedMs: number }>((resolve,reject) => {
    const times: number[] = [];
    let detected = 0, core = 0, multiple = 0, next = -1, callback = 0;
    const began = performance.now();
    let previousGeometry = "", geometryChanged = false;
    const markChanged = () => { geometryChanged = true; };
    const track = camera && video.srcObject instanceof MediaStream ? video.srcObject.getVideoTracks()[0] : undefined;
    const facing = track?.getSettings().facingMode || el<HTMLSelectElement>("facing")?.value || "user";
    const practice = document.querySelector<HTMLElement>(".practice");
    const buffer = document.createElement("canvas");
    let physicalQuarter = 0;
    function sense(event: DeviceOrientationEvent) {
      if (event.beta !== null && event.gamma !== null) physicalQuarter = sidewaysQuarter(event.beta,event.gamma,physicalQuarter);
    }
    function interrupted() {
      clean(); reject(new Error("دوربین قطع شد. دسترسی را بررسی کنید و تمرین را دوباره شروع کنید."));
    }
    const clean = () => {
      window.removeEventListener("deviceorientation", sense);
      document.body.removeAttribute("data-camera-quarter");
      video.removeAttribute("data-turn"); video.style.removeProperty("--camera-rotation");
      track?.removeEventListener("ended", interrupted);
      screen.orientation?.removeEventListener("change", markChanged);
      window.removeEventListener("orientationchange", markChanged);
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
      const wide = window.matchMedia("(orientation: landscape)").matches;
      const virtual = camera && practice && !wide ? physicalQuarter : 0;
      const turns = camera ? cameraTurns(virtual, wide || physicalQuarter !== 0, facing === "user", selfieFix?.checked ?? false) : 0;
      if (practice && camera) {
        if (virtual) document.body.dataset.cameraQuarter = String(virtual);
        else document.body.removeAttribute("data-camera-quarter");
      }
      const w = turns % 2 ? video.videoHeight : video.videoWidth;
      const h = turns % 2 ? video.videoWidth : video.videoHeight;
      if (!w || !h) return;
      const geometry = [w,h,turns,virtual,screen.orientation?.angle ?? window.matchMedia("(orientation: landscape)").matches].join("/");
      if (camera && previousGeometry && (geometryChanged || previousGeometry !== geometry)) {
        judge?.resetFrame();
      }
      previousGeometry = geometry;
      geometryChanged = false;
      if (overlay.width !== w || overlay.height !== h) { overlay.width = w; overlay.height = h; }
      let input: HTMLVideoElement | HTMLCanvasElement = video;
      if (turns) {
        orientPixels(buffer.getContext("2d")!,video,video.videoWidth,video.videoHeight,turns);
        input = buffer;
        video.dataset.turn = turns % 2 ? "quarter" : "half";
        video.style.setProperty("--camera-rotation", (turns * 90) + "deg");
      } else {
        video.removeAttribute("data-turn"); video.style.removeProperty("--camera-rotation");
      }
      const result = model.detectForVideo(input, ms);
      times.push(performance.now()-t);
      if (result.landmarks.length) detected++;
      if (result.landmarks.length > 1) multiple++;
      if (result.landmarks.some(p => [11,12,23,24].every(i => p[i].visibility >= .6))) core++;
      if (judge) {
        judge.update(ms,result.landmarks,result.worldLandmarks,w,h);
        displayJudge(judge);
      }
      draw(result.landmarks);
      el("metrics").textContent = (camera ? "وضوح دوربین " + video.videoWidth + "×" + video.videoHeight + " · " : "") + "فریم‌های تحلیل‌شده " + times.length + " · بدن شناسایی‌شده " + result.landmarks.length;
    }
    function frame(_: number, meta: VideoFrameCallbackMetadata) {
      try {
        const ms = camera ? performance.now() : meta.mediaTime*1000;
        if (next < 0) next = ms;
        if (ms + 1 >= next) {
          analyze(ms);
          next += Math.max(1, Math.floor((ms+1-next)*fps/1000)+1)*1000/fps;
        }
        callback = video.requestVideoFrameCallback(frame);
      } catch (error) { clean(); reject(error); }
    }
    if (camera) {
      window.addEventListener("deviceorientation", sense);
      track?.addEventListener("ended", interrupted);
      screen.orientation?.addEventListener("change", markChanged);
      window.addEventListener("orientationchange", markChanged);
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

export async function timed<T>(operation: Promise<T>, signal: AbortSignal, timeoutMs: number, dispose?: (value:T)=>void) {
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

export function displayJudge(judge: MotionJudge) {
  if (judge instanceof PlankJudge) {
    el("pushup-count").textContent = seconds(judge.currentMs);
    el("plank-best").textContent = "بهترین بازه: " + seconds(judge.longestMs) + " ثانیه";
  } else {
    el("pushup-count").textContent = String(judge.repTimesMs.length);
  }
  const cue = el("pushup-cue");
  if (cue.textContent !== judge.cue) cue.textContent = judge.cue;
}

