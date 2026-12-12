import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { dayKey, entries, goalsFor, localDate, monthKey, shiftDay } from "../personal/planner";
import type { Entry } from "../personal/planner";
import cup from "../assets/profile/growth-cup.webp";

export function GrowthPath({ en }: { en: boolean }) {
  const [records, setRecords] = useState<Entry[] | null>(null);
  const [today, setToday] = useState(() => dayKey(new Date()));
  const [failed, setFailed] = useState(false);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let request = 0;
    async function refresh() {
      const current = ++request;
      setToday(dayKey(new Date()));
      try {
        const saved = await entries();
        if (current === request) { setRecords(saved); setFailed(false); }
      } catch {
        if (current === request) setFailed(true);
      }
    }
    void refresh();
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("winext-personal") : null;
    channel?.addEventListener("message", refresh);
    window.addEventListener("focus", refresh);
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(() => setToday(dayKey(new Date())), midnight.getTime() - Date.now() + 50);
    return () => {
      request++;
      clearTimeout(timer);
      channel?.close();
      window.removeEventListener("focus", refresh);
    };
  }, [today]);

  if (failed) return <p role="alert">{en ? "Could not read the planner on this device." : "خواندن برنامهٔ این دستگاه ممکن نشد."}</p>;
  if (!records) return <p role="status">{en ? "Reading your planner…" : "در حال خواندن برنامه…"}</p>;

  const locale = en ? "en" : "fa-IR";
  const dateFormat = new Intl.DateTimeFormat(locale, { year: "numeric", month: "2-digit", day: "2-digit" });
  const marked = new Set(records.filter(entry => entry.kind === "mark").map(entry => entry.key));
  function focusDay(first: boolean) {
    const target = list.current?.querySelector<HTMLElement>(first ? "li:first-child summary" : "li:last-child summary");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return <section className="growth-week">
    <p className="growth-motto">{en ? "Every step brings you closer to your best self" : "هر قدم، یک قدم به نسخه بهتر خودت"}</p>
    <div className="growth-summit">
      <button type="button" className="growth-goal" onClick={() => focusDay(true)}>
        <img src={cup} alt=""/>
        <span><strong>{en ? "7 days of discipline" : "۷ روز متوالی دیسیپلین"}</strong>
          <small>{en ? "Build a stronger you!" : "ساختن نسخه قوی‌تر خودت!"}</small></span><Icon name="right"/>
      </button>
    </div>
    <ol className="growth-days" ref={list} aria-label={en ? "Your last seven days" : "هفت روز اخیر شما"}>
      {Array.from({ length: 7 }, (_, index) => {
        const day = shiftDay(today, -index);
        const goals = goalsFor(records, monthKey(day)).filter(goal => marked.has("mark:" + goal.key + ":" + day));
        const titles = goals.map(goal => goal.title);
        for (const entry of records) {
          if (entry.kind === "slot" && entry.done && entry.key.startsWith("slot:" + day + ":")) titles.push(entry.title);
          if (entry.kind === "routine" && entry.done && entry.key.startsWith("routine:" + day + ":"))
            titles.push(entry.key.endsWith(":morning") ? (en ? "Morning routine" : "روتین صبح") : (en ? "Night routine" : "روتین شب"));
        }
        const photo = goals.find(goal => goal.image)?.image;
        const done = titles.length > 0;
        const dayLabel = (en ? "Day " : "روز ") + (7 - index).toLocaleString(locale);
        const dateLabel = dateFormat.format(localDate(day));
        return <li key={day} data-done={done}>
          <details className="growth-entry" data-award={done && !photo || undefined}>
            <summary aria-label={[dayLabel, dateLabel, done ? (en ? "Completed" : "انجام شده") : (en ? "No activity recorded" : "انجام کاری ثبت نشده")].join("، ")}>
              <span className="growth-marker">
                {photo ? <img src={photo} alt={en ? "Your activity photo" : "عکس فعالیت شما"}/> :
                  <span className="growth-stage-art" data-stage={done ? 6 : index % 6} aria-hidden="true"/>}
              </span>
              <span className="growth-date">
                <time dateTime={day} dir="ltr">{dateLabel}</time>
                <span className="growth-status"><b>{done && !photo ? (en ? "I did it!" : "من انجام دادم") : dayLabel}</b>
                  {done ? <Icon name="check"/> : <i aria-hidden="true"/>}</span>
              </span>
            </summary>
            <p dir="auto">{done ? titles.join(en ? ", " : "، ") : (en ? "No completion recorded" : "انجام کاری ثبت نشده")}</p>
          </details>
        </li>;
      })}
    </ol>
    <div className="growth-end"><button type="button" aria-label={en ? "Go to the first day of this week" : "رفتن به روز اول این مسیر"}
      onClick={() => focusDay(false)}/></div>
  </section>;
}
