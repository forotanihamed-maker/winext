import { faNumber } from "../../lib/preview";
import type { Ctx, SheetName } from "../../types";
import { lazy, Suspense } from "react";
import { TimerSheet } from "./TimerSheet";

const Inbox = lazy(async () => ({default: (await import("./Inbox")).Inbox}));

export function SheetContent({ name, ctx }: { name: Exclude<SheetName, "menu">; ctx: Ctx }) {
  const { state, solo, view } = ctx;

  switch (name) {
    case "notifications":
      return <Suspense fallback={<p role="status">در حال باز کردن صندوق…</p>}><Inbox ctx={ctx}/></Suspense>;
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
