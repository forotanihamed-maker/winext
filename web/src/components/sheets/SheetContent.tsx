import { faNumber } from "../../lib/preview";
import type { Ctx, SheetName } from "../../types";
import { TimerSheet } from "./TimerSheet";

export function SheetContent({ name, ctx }: { name: Exclude<SheetName, "menu">; ctx: Ctx }) {
  const { state, solo, view } = ctx;

  switch (name) {
    case "notifications":
      return <p>هنوز پیامی برای نمایش وجود ندارد.</p>;
    case "history":
      return <>
        {solo.journal.history.length ? <ol className="sheet-list">{solo.journal.history.slice().reverse().map(entry =>
          <li key={entry.id}>{new Date(entry.finishedAt).toLocaleString("fa-IR",{dateStyle:"medium",timeStyle:"short"})} · {faNumber.format(entry.minutes)} دقیقه</li>)}</ol>
          : <p>هنوز جلسه‌ای کامل نشده است.</p>}
        {view==="calm" && state.meditationMinutes>0 && <p>تمرین‌های قبلی بدون تاریخ: {faNumber.format(state.meditationMinutes)} دقیقه</p>}
      </>;
    case "timer":
      return <TimerSheet ctx={ctx} />;
    default:
      return null;
  }
}
