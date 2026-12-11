import { ProfileMenu } from "../../profile/ProfileMenu";
import { faNumber } from "../../lib/preview";
import type { Ctx, SheetName } from "../../types";
import { TimerSheet } from "./TimerSheet";

export function SheetContent({ name, ctx }: { name: SheetName; ctx: Ctx }) {
  const { state, solo, view, save, closeSheet, announce } = ctx;

  switch (name) {
    case "menu":
      return <ProfileMenu/>;
    case "notifications":
      return <p>هنوز پیامی برای نمایش وجود ندارد.</p>;
    case "focus":
      return (
        <>
          <p>یک تمرین کوتاه در هر روز، از توجه به تنفس تا تمرکز بر یک کار مشخص.</p>
          <ol className="sheet-list">
            <li>هفتهٔ اول · توجه به تنفس</li>
            <li>هفتهٔ دوم · تمرکز بر یک کار</li>
            <li>هفتهٔ سوم · ساختن عادت روزانه</li>
          </ol>
          <button className="primary-button" type="button" onClick={() => {
            save("focusJoined", !state.focusJoined);
            closeSheet();
            announce(state.focusJoined ? "دنبال‌کردن برنامه لغو شد." : "برنامه به فهرست شما اضافه شد.");
          }}>
            {state.focusJoined ? "لغو دنبال‌کردن" : "دنبال‌کردن برنامه"}
          </button>
        </>
      );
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
