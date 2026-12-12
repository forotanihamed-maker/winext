import { Icon } from "../components/Icon";
import { useSolo } from "../lib/useSolo";
import type { Activity } from "../lib/solo";
import { useHub } from "./context";
import { fa, mediaKey } from "./model";
import { HubLink, Panel, SavedFile } from "./ui";
import growthArt from "../assets/progress/growth-brain.webp";

export function GrowthCard({ activity = "mind" }: { activity?: Activity }) {
  const { route } = useHub();
  return <section className="ph-mind-card" aria-label="کارت رشد">
    <h3><img src={growthArt} alt="" /><span>{activity === "mind" ? "رشد ذهنی" : "آرامش درونی"}</span></h3>
    <div className="ph-growth-links">
      <HubLink to={{ ...route, screen: "souvenir" }}><Icon name="camera" />عکس یادگاری</HubLink>
      <HubLink to={{ ...route, screen: "growth-log" }}><Icon name="growth" />سابقه رشد</HubLink>
    </div>
  </section>;
}

export function DayRecords() {
  const { route, rows, ready } = useHub();
  const focus = route.item === "focus";
  const activity = route.section === "calm" ? "calm" : "mind";
  const solo = useSolo(focus && route.screen === "growth-log" ? activity : null);
  const fallback = { ...route, screen: "day" as const };
  if (route.screen === "souvenir") {
    const item = focus ? "focus-" + activity : route.item;
    return <Panel title="عکس یادگاری" fallback={fallback}>
      <SavedFile id={mediaKey(item, "souvenir")} accept="image" label="انتخاب عکس" />
    </Panel>;
  }
  const prefix = mediaKey(route.item, "report-");
  const history = focus
    ? solo.journal.history.flatMap(s => s.courseDay ? [{ key:s.id, day:s.courseDay, when:s.finishedAt, detail:fa(s.minutes) + " دقیقه تمرین" }] : [])
    : rows.flatMap(r => r.type === "file" && r.key.startsWith(prefix)
      ? [{ key:r.key, day:Number(r.key.slice(prefix.length).split("-")[0]), when:r.savedAt, detail:r.name }] : []);
  history.sort((a,b) => (b.when ?? 0) - (a.when ?? 0) || b.day - a.day);
  return <Panel title="سابقه رشد" fallback={fallback}>
    {solo.failed ? <p role="alert">خواندن سابقه ممکن نشد. <button onClick={() => void solo.sync()}>تلاش دوباره</button></p>
      : !(focus ? solo.ready : ready) ? <p role="status">در حال خواندن سابقه…</p>
      : history.length ? <ol className="ph-growth-log">{history.map(s => <li key={s.key}>
        <strong>روز {fa(s.day)}</strong> · {s.detail} {s.when && <small>{new Date(s.when).toLocaleDateString("fa-IR")}</small>}
      </li>)}</ol> : <p>{focus ? "هنوز تمرینی از این برنامه کامل نشده است." : "هنوز گزارشی از تمرین‌های این چالش ثبت نشده است."}</p>}
  </Panel>;
}

