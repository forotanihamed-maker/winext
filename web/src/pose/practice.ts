import "./lab.css";
import { openModel } from "./model";
import { displayJudge, draw, openCamera, sample, timed } from "./session";
import { PushupJudge } from "./pushup";
import { SquatJudge } from "./squat";
import { PlankJudge } from "./plank";

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const exercise = get<HTMLSelectElement>("exercise"), video = get<HTMLVideoElement>("input");
const facing = get<HTMLSelectElement>("facing");
const start = get<HTMLButtonElement>("start"), stop = get<HTMLButtonElement>("stop");
const panel = get("pushup-panel"), status = get("status"), result = get("result");
let session: AbortController | undefined;
const guides: Record<string,string> = {
  pushup: "گوشی را روبه‌رو، نزدیک زمین بگذارید. شانه، لگن و دست‌ها در کادر باشند. ابتدای ست در وضعیت بالا کمی ثابت بمانید.",
  squat: "از پهلو بایستید. شانه، لگن، زانو و مچ پا در کادر باشند. از ایستادن شروع کنید.",
  plank: "گوشی را از پهلو در ارتفاع لگن قرار دهید. ساعد و تمام پاها در کادر باشند."
};
function prepare() {
  get("guide").textContent = guides[exercise.value];
  result.textContent = ""; get("metrics").textContent = ""; status.textContent = "آماده";
}
const selfieSetting = document.querySelector<HTMLElement>(".selfie-setting")!;
facing.onchange = () => { selfieSetting.hidden = facing.value !== "user"; };
exercise.onchange = prepare;
const requested = new URLSearchParams(location.search).get("exercise");
if (requested && Object.hasOwn(guides, requested)) exercise.value = requested;
prepare();
start.onclick = async () => {
  if (session) return;
  session = new AbortController();
  const {signal} = session;
  let camera: Awaited<ReturnType<typeof openCamera>> | undefined;
  let model: Awaited<ReturnType<typeof openModel>> | undefined;
  let wakeLock: WakeLockSentinel | undefined;
  const judge = exercise.value === "squat" ? new SquatJudge() : exercise.value === "plank" ? new PlankJudge() : new PushupJudge();
  start.disabled = exercise.disabled = facing.disabled = true; stop.disabled = false;
  status.textContent = "در انتظار دسترسی به دوربین…"; result.textContent = ""; get("metrics").textContent = "";
  try {
    if (!video.requestVideoFrameCallback) throw new Error("برای دریافت فریم، مرورگر یا Android System WebView را به‌روز کنید.");
    document.body.classList.add("running");
    if (window.matchMedia("(pointer: coarse)").matches && document.documentElement.requestFullscreen) {
      // Chrome accepts the orientation lock only in fullscreen entered from a user gesture.
      try {
        await timed(document.documentElement.requestFullscreen(),signal,3000);
        const orientation = screen.orientation as ScreenOrientation & {lock?: (value: string) => Promise<void>};
        if (orientation?.lock) await timed(orientation.lock("any"),signal,2000);
      } catch { /* Safari and embedded browsers follow the device orientation instead. */ }
    }
    signal.throwIfAborted();
    camera = await openCamera(signal,facing.value);
    video.srcObject = camera.stream;
    await timed(video.play(),signal,10000);
    status.textContent = "در حال آماده‌سازی داور…";
    model = await timed(openModel("CPU", judge instanceof PushupJudge),signal,90000,m => m.close());
    wakeLock = await timed(navigator.wakeLock?.request("screen") ?? Promise.resolve(undefined),signal,2000,lock => { void lock?.release(); }).catch(() => undefined);
    signal.throwIfAborted();
    panel.hidden = false;
    get("rep-label").textContent = judge instanceof PlankJudge ? "زمان جاری (ثانیه)" : "تکرار کامل";
    get("plank-best").hidden = !(judge instanceof PlankJudge);
    displayJudge(judge);
    status.textContent = "تمرین در حال اجراست";
    const stats = await sample(model,5,true,signal,judge,true);
    if (signal.reason === "background") return;
    if (judge instanceof PlankJudge) judge.finish(performance.now());
    const score = judge instanceof PlankJudge ? Math.floor(judge.longestMs/1000) : judge.repTimesMs.length;
    result.textContent = "نتیجهٔ ست · " + score.toLocaleString("fa-IR") + (judge instanceof PlankJudge ? " ثانیه پلانک پیوسته" : " تکرار کامل");
    status.textContent = stats.detected ? "ست پایان یافت." : "در این ست بدنی پیدا نشد. نور و فاصله را بررسی کنید و در صورت نیاز دوربین پشت را انتخاب کنید.";
  } catch (error) {
    if (signal.aborted) status.textContent = "تمرین متوقف شد.";
    else if (error instanceof DOMException && error.name === "NotAllowedError") status.textContent = "اجازهٔ دوربین داده نشد. در تنظیمات برنامه یا مرورگر، دسترسی دوربین را فعال کنید و دوباره شروع کنید.";
    else if (error instanceof DOMException && error.name === "NotFoundError") status.textContent = "دوربین پیدا نشد. اتصال دوربین را بررسی کنید.";
    else status.textContent = error instanceof Error ? error.message : "تمرین اجرا نشد. دوباره امتحان کنید.";
  } finally {
    if (signal.reason === "background") status.textContent = "تمرین با خروج از صفحه متوقف شد.";
    camera?.close(); video.pause(); video.srcObject = null; draw([]);
    model?.close(); await wakeLock?.release().catch(() => {});
    if (document.fullscreenElement) {
      try { screen.orientation?.unlock?.(); } catch { /* No orientation lock was acquired. */ }
      await document.exitFullscreen().catch(() => {});
    }
    document.body.classList.remove("running");
    panel.hidden = true; start.disabled = exercise.disabled = facing.disabled = false; stop.disabled = true;
    session = undefined;
  }
};
stop.onclick = () => session?.abort("finish");
document.addEventListener("visibilitychange", () => { if (document.hidden) session?.abort("background"); });
window.addEventListener("pagehide", () => session?.abort("background"));
