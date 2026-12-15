import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { dayKey, entries, localDate, shiftDay } from "../personal/planner";
import { medalArt } from "./catalog";
import { useHub } from "./context";
import { fa, mediaKey, today } from "./model";
import { backTo, embedded } from "./navigation";
import { saveFile } from "./storage";
import { useLocalFile } from "./useLocalFile";
import camera from "../assets/progress/honors-camera.png";
import medal from "../assets/progress/honors-medal.png";
import cup from "../assets/progress/honors-cup.png";
import photo from "../assets/progress/honors-photo.png";
import "./challenge-honors.css";

const weekday = new Intl.DateTimeFormat("fa-IR", { weekday: "long" });

// Browser download requests may bypass the service worker. Resolve the cached art before the tap.
function useMedalFile(art: string, earned: boolean) {
  const [file, setFile] = useState<{ art: string; url: string }>();
  const native = embedded();
  useEffect(() => {
    if (!earned || native) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    let active = true;
    let url = "";
    async function prepare() {
      try {
        const response = await fetch(art, { signal: controller.signal });
        const image = await response.blob();
        if (active && response.ok && image.type === "image/webp") url = URL.createObjectURL(image);
      } catch {
        // A missing file must not be presented as a successful download.
      } finally {
        clearTimeout(timeout);
        if (active) setFile({ art, url });
      }
    }
    void prepare();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timeout);
      if (url) URL.revokeObjectURL(url);
    };
  }, [art, earned, native]);
  if (!earned) return;
  if (native) return "/save-medal?asset=" + encodeURIComponent(new URL(art, location.href).pathname);
  return file?.art === art ? file.url : undefined;
}

function useDiscipline(scope: string) {
  const { rows } = useHub();
  const [planner, setPlanner] = useState<string[]>();
  const [day, setDay] = useState(today);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let request = 0;
    async function refresh() {
      const current = ++request;
      setDay(today());
      try {
        const records = await entries();
        if (request !== current) return;
        const days = new Set<string>();
        for (const row of records) {
          if (row.kind === "mark" && row.key.startsWith("mark:goal:")) days.add(row.key.slice(-10));
          if ((row.kind === "slot" || row.kind === "routine") && row.done) days.add(row.key.split(":")[1]);
        }
        setPlanner([...days]);
        setFailed(false);
      } catch { if (request === current) setFailed(true); }
    }
    void refresh();
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("winext-personal") : null;
    channel?.addEventListener("message", refresh);
    window.addEventListener("focus", refresh);
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(refresh, midnight.getTime() - Date.now() + 50);
    return () => {
      request++;
      channel?.close();
      window.removeEventListener("focus", refresh);
      clearTimeout(timer);
    };
  }, [day]);
  const done = new Set(planner);
  for (const row of rows) {
    if (row.type === "file" && row.key.startsWith(mediaKey(scope, "report-")) && row.savedAt)
      done.add(dayKey(new Date(row.savedAt)));
    if (row.type === "checklist" && row.key.startsWith("list:" + scope + ":") && row.confirmed && row.confirmedAt)
      done.add(dayKey(new Date(row.confirmedAt)));
  }
  const week = Array.from({ length: 7 }, (_, i) => shiftDay(day, i - 6));
  const earned = [...done].some(end => end <= day &&
    week.every((_, i) => done.has(shiftDay(end, -i))));
  return { week, done, earned, failed, ready: !!planner };
}

export function ChallengeHonors({ scope }: { scope: string }) {
  const { route, notice, run } = useHub();
  const key = mediaKey(scope, "souvenir");
  const { url } = useLocalFile(key);
  const { week, done, earned, ready, failed } = useDiscipline(scope);
  const [busy, setBusy] = useState(false);
  const medalFile = useMedalFile(route.item === "morning" ? medalArt[1] : medalArt[10], earned);
  const dismiss = () => backTo(route.item ? { ...route, screen: "day" } : { screen: "pros", section: "mine" });
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") dismiss(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  });
  async function select(file?: File) {
    if (!file || busy) return;
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
      notice("یک عکس با حجم حداکثر ۱۰ مگابایت انتخاب کنید.");
      return;
    }
    setBusy(true);
    await run(async () => {
      const image = new Image();
      image.src = URL.createObjectURL(file);
      try { await image.decode(); }
      catch { throw Error("عکس قابل نمایش نیست. فایل دیگری انتخاب کنید."); }
      finally { URL.revokeObjectURL(image.src); }
      await saveFile(key, file);
    }, "عکس یادگاری روی این دستگاه ذخیره شد.");
    setBusy(false);
  }
  return <section className="honors-frame" aria-labelledby="honors-title">
    <header>
      <button type="button" className="honors-close" aria-label="بستن" onClick={dismiss}><Icon name="close"/></button>
      <h2 id="honors-title"><span>افتخارات</span> و عملکرد <Icon name="star"/></h2>
    </header>
    <section className="honors-row honors-memory">
      <img className="honors-symbol" src={photo} alt=""/>
      <h3>عکس یادگاری</h3>
      <p>عکس خودت رو اینجا آپلود کن و<br/>جزو چالش‌گران برتر باش!</p>
      <label className="honors-file">
        <img className="honors-art" src={url || camera} data-photo={!!url} alt={url ? "عکس یادگاری شما" : ""}/>
        <span className="honors-action"><Icon name="download"/>{busy ? "در حال ذخیره…" : "انتخاب عکس"}</span>
        <input className="sr-only" type="file" accept="image/*" aria-label="انتخاب عکس" disabled={busy}
          onChange={e => { void select(e.target.files?.[0]); e.target.value = ""; }}/>
      </label>
    </section>
    <section className="honors-row honors-medal">
      <img className="honors-symbol" src={cup} alt=""/>
      <img className="honors-art" src={medal} alt=""/>
      <h3>دریافت فایل مدال افتخار</h3>
      <p>بعد از ۷ روز دیسیپلین،<br/>فایل مدال افتخار خودت رو دریافت کن.</p>
      {medalFile ? <a className="honors-action" download={embedded() ? undefined : "winext-medal.webp"} href={medalFile}>
        <Icon name="download"/>دریافت فایل</a>
        : <button type="button" className="honors-action" disabled={earned && medalFile === undefined}
          onClick={() => notice(earned ? "فایل مدال در دسترس نیست. پس از اتصال، صفحه را تازه کنید." : "پس از ۷ روز متوالی دیسیپلین، فایل مدال باز می‌شود.")}>
          <Icon name="download"/>دریافت فایل</button>}
    </section>
    <section className="honors-row honors-week">
      <h3><span aria-hidden="true"><i/><i/><i/></span>عملکرد ۷ روز گذشته</h3>
      <p>{failed ? "خواندن برنامهٔ این دستگاه ممکن نشد." : !ready ? "در حال خواندن عملکرد…" : "مشاهدهٔ روزهایی که دیسیپلین رو رعایت کردی:"}</p>
      <ol aria-label="هفت روز اخیر شما">{week.map((date, index) =>
        <li key={date} data-done={done.has(date)} aria-label={weekday.format(localDate(date)) + (done.has(date) ? "، انجام شده" : "، ثبت نشده")}>
          <time dateTime={date}>{weekday.format(localDate(date))}</time>
          <span>(روز {fa(index+1)})</span>
          {done.has(date) ? <Icon name="check"/> : <i aria-hidden="true"/>}
        </li>)}</ol>
    </section>
  </section>;
}
