import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { dayKey, localDate, shiftDay } from "../personal/planner";
import { clockText, kilometres } from "./run";
import type { RunRecord } from "./run";
import { markRest, readWeek } from "./storage";

const dayName = new Intl.DateTimeFormat("fa-IR", { weekday: "long" });
const shortDate = new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric" });
const hour = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", hour12: false });

export function RunWeek({ now, revision, onRestChange }: { now: number; revision: number; onRestChange: () => void }) {
  const [offset, setOffset] = useState(0);
  const [opened, setOpened] = useState("");
  const [snapshot, setSnapshot] = useState<{ week: string; runs: RunRecord[]; rest: string[] } | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const today = new Date(now);
  const first = shiftDay(dayKey(today), -((today.getDay() + 1) % 7) + offset * 7);
  const last = shiftDay(first, 6);
  useEffect(() => {
    let current = true;
    const start = localDate(first), end = localDate(shiftDay(first, 7));
    start.setHours(0, 0, 0, 0); end.setHours(0, 0, 0, 0);
    readWeek(start.getTime(), end.getTime(), first, last).then(data => {
      if (current) { setSnapshot({ week: first, ...data }); setError(""); }
    }).catch(() => { if (current) setError("خواندن سابقه از حافظهٔ دستگاه ممکن نشد."); });
    return () => { current = false; };
  }, [first, last, revision, retry]);
  async function toggleRest(day: string, value: boolean) {
    try { await markRest(day, value); onRestChange(); }
    catch { setError("تغییر روز استراحت ذخیره نشد."); }
  }

  return <section className="run-week" aria-label="سابقهٔ دویدن">
    {error && <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>تلاش دوباره</button></p>}
    {snapshot?.week !== first ? <p role="status">در حال خواندن سابقه…</p> :
      Array.from({ length: 7 }, (_, i) => {
        const key = shiftDay(first, 6 - i);
        const date = localDate(key), label = dayName.format(date);
        const runs = snapshot.runs.filter(run => dayKey(new Date(run.finishedAt)) === key);
        const rest = snapshot.rest.includes(key), expanded = opened === key;
        const total = runs.reduce((ms, run) => ms + run.elapsedMs, 0);
        return <div className="run-day" key={key} data-trained={runs.length > 0 || undefined}>
          <button type="button" className="run-day-toggle" aria-expanded={expanded} aria-controls={"day-" + key}
            aria-label={label + "، " + shortDate.format(date)} onClick={() => setOpened(expanded ? "" : key)}>
            <b>{label}</b><Icon name={rest && !runs.length ? "bed" : "clock"} />
            <span>{runs.length ? <bdi>{clockText(total)}</bdi> : rest ? "استراحت" : "بدون ثبت"}</span><Icon name="right" />
          </button>
          {expanded && <div id={"day-" + key} className="run-day-detail">
            {runs.length ? <ul>{runs.map(run => <li key={run.id}>
              <span>شروع {hour.format(run.startedAt)}</span>
              <time aria-label="مدت دویدن" dir="ltr">{clockText(run.elapsedMs)}</time>
              <span>{run.distanceM === null ? "مکان ثبت نشد" : kilometres(run.distanceM) + " کیلومتر"}</span>
            </li>)}</ul> : <p>برای این روز دویدنی ثبت نشده است.</p>}
            <button type="button" aria-pressed={rest} onClick={() => void toggleRest(key, !rest)}>
              {rest ? "برداشتن روز استراحت" : "علامت‌زدن روز استراحت"}
            </button>
          </div>}
        </div>;
      })}
    <nav className="run-week-nav" aria-label="انتخاب هفته">
      <button className="icon-button" aria-label="هفتهٔ قبل" onClick={() => setOffset(n => n - 1)}><Icon name="right" /></button>
      <button onClick={() => setOffset(0)} aria-label="هفتهٔ جاری">{shortDate.format(localDate(first))} تا {shortDate.format(localDate(last))}</button>
      <button className="icon-button" aria-label="هفتهٔ بعد" disabled={!offset} onClick={() => setOffset(n => n + 1)}><Icon name="left" /></button>
    </nav>
    <details className="run-rest-guide"><summary>روزهای استراحت بر اساس سطح حساب</summary>
      <p>سطح ۵۰ درصد، ۴ روز · سطح ۱۳ درصد، ۳ روز · سطح ۱ درصد، ۱ روز</p>
      <p>در حالت مهمان، روزهای استراحت را در تقویم همین دستگاه علامت بزنید.</p>
    </details>
  </section>;
}
