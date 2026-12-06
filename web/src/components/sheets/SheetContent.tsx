import { Icon } from "../Icon";
import { VIEW_TITLES, faNumber, href } from "../../lib/preview";
import type { Ctx, SheetName } from "../../types";
import { TimerSheet } from "./TimerSheet";

export function SheetContent({ name, ctx }: { name: SheetName; ctx: Ctx }) {
  const { state, stats, view, save, closeSheet, announce } = ctx;

  switch (name) {
    case "menu":
      return (
        <nav aria-label="مسیرهای منو">
          <a className="sheet-row" href="?view=profile"><Icon name="list" />ورود و پروفایل من</a>
          {(["home", "calm"] as const).map((page) => (
            <a className="sheet-row" key={page} aria-current={view === page ? "page" : undefined} {...ctx.link(href(page))}>
              <Icon name={page === "home" ? "growth" : "lotus"} />
              <span>{VIEW_TITLES[page]}</span>
            </a>
          ))}
          <button type="button" className="sheet-row" disabled><Icon name="list" />نظم شخصی</button>
          <button type="button" className="sheet-row" disabled><Icon name="target" />پیشرفت</button>
        </nav>
      );
    case "notifications":
      return (
        <>
          <div className="sheet-row"><Icon name="lotus" />برای یک مکث کوتاه وقت بگذارید.</div>
          <div className="sheet-row"><Icon name="flame" />تداوم تمرین شما به {faNumber.format(stats.streak)} روز رسید.</div>
        </>
      );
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
    case "timer":
      return <TimerSheet ctx={ctx} />;
    default:
      return null;
  }
}
