import { Icon } from "../Icon";
import { HelpLink } from "../../help/HelpLink";
import { VIEW_TITLES, faNumber, href } from "../../lib/preview";
import type { Ctx, SheetName } from "../../types";
import { TimerSheet } from "./TimerSheet";

export function SheetContent({ name, ctx }: { name: SheetName; ctx: Ctx }) {
  const { state, solo, view, save, closeSheet, announce } = ctx;

  switch (name) {
    case "menu": {
      const day = view === "routines" || view === "activities" ? new URLSearchParams(location.search).get("day") : null;
      const activityUrl = href("activities") + (day ? "&day=" + encodeURIComponent(day) : "");
      return (
        <nav aria-label="مسیرهای منو">
          <a className="sheet-row" href="?view=profile"><Icon name="list" />ورود و پروفایل من</a>
          {(["home", "calm", "mind"] as const).map((page) => (
            <a className="sheet-row" key={page} aria-current={view === page ? "page" : undefined} {...ctx.link(href(page))}>
              <Icon name={page === "home" ? "growth" : "lotus"} />
              <span>{VIEW_TITLES[page]}</span>
            </a>
          ))}
          <a className="sheet-row" {...ctx.link(activityUrl)}><Icon name="list" />نظم شخصی</a>
          <a className="sheet-row" href="?view=duels"><Icon name="duel" />دوئل‌ها</a>
          <a className="sheet-row" href="?view=sample"><Icon name="target" />مشاهدهٔ چالش نمونه</a>
          <button type="button" className="sheet-row" disabled><Icon name="target" />پیشرفت</button>
          <HelpLink section="tutorial" className="sheet-row"><Icon name="play" />آموزش برنامه</HelpLink>
          <HelpLink section="about" className="sheet-row"><Icon name="info" />درباره ما و قوانین</HelpLink>
        </nav>
      );
    }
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
