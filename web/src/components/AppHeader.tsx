import { Icon } from "./Icon";
import { href } from "../lib/preview";
import type { Ctx } from "../types";

export function AppHeader({ ctx, onBack }: { ctx: Ctx; onBack?: () => void }) {
  const { view, openSheet, link } = ctx;
  const isCalm = view === "calm" || view === "mind";
  return (
    <header className="app-header" dir="ltr">
      <button className="icon-button" type="button" aria-label="منو" aria-haspopup="dialog" onClick={() => openSheet("menu")}>
        <Icon name="menu" />
      </button>
      {isCalm ? (view === "mind" && (
        <button className="icon-button header-end bell-button" type="button" aria-label="اعلان‌ها" aria-haspopup="dialog" onClick={() => openSheet("notifications")}>
          <Icon name="bell" />
        </button>
      )) : (
        <>
          <div className="header-brand">
            <a className="wordmark" lang="en" {...link(href("home"))}>WIN<span>EXT</span><small>.app</small></a>
            <button className="icon-button inbox-button" type="button" aria-label="صندوق پیام‌ها" aria-haspopup="dialog" data-unread={!ctx.state.notificationsRead || undefined} onClick={() => openSheet("notifications")}>
              <Icon name="heart" />
            </button>
          </div>
          {onBack ? <button className="icon-button header-end rank-button" type="button" aria-label="بازگشت" onClick={onBack}><Icon name="rank"/></button> : <a className="icon-button header-end rank-button" {...link("?view=progress&screen=levels&section="+view)} aria-label="سطح‌ها">
            <Icon name="rank" />
          </a>}
        </>
      )}
    </header>
  );
}
