import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { dayKey, entries, goalsFor, localDate, monthKey, shiftDay } from "../personal/planner";
import type { Entry } from "../personal/planner";

export function GrowthPath({ en }: { en: boolean }) {
  const [records, setRecords] = useState<Entry[] | null>(null);
  const [today, setToday] = useState(() => dayKey(new Date()));
  const [failed, setFailed] = useState(false);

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

  const dateFormat = new Intl.DateTimeFormat(en ? "en" : "fa-IR", { month: "short", day: "numeric", weekday: "short" });
  const marked = new Set(records.filter(entry => entry.kind === "mark").map(entry => entry.key));
  return <section className="growth-week">
    <h2><Icon name="trophy"/>{en ? "Seven days of personal discipline" : "هفت روز نظم شخصی"}</h2>
    <ol className="growth-days">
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
        return <li key={day} data-done={titles.length > 0}>
          <span className="growth-marker">{photo ? <img src={photo} alt=""/> : <Icon name={titles.length ? "check" : "calendar-check"}/>}</span>
          <div><time dateTime={day}>{dateFormat.format(localDate(day))}</time>
            <p>{titles.length ? titles.join(en ? ", " : "، ") : (en ? "No completion recorded" : "انجام کاری ثبت نشده")}</p></div>
        </li>;
      })}
    </ol>
  </section>;
}
