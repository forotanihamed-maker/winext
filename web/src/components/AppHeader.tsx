import type { Ref } from "react";
import { Icon } from "./Icon";
import { href } from "../lib/preview";
import { nextFocusDay } from "../lib/solo";
import { hubUrl } from "../progress/navigation";
import type { Ctx } from "../types";

export function AppHeader({ ctx, levelsHref, onBack, onMenuBack, closingLevels = false, rankRef }: { ctx: Ctx; levelsHref?: string; onBack?: () => void; onMenuBack?: () => void; closingLevels?: boolean; rankRef?:Ref<HTMLButtonElement> }) {
  const { view, openSheet, link } = ctx;
  const isCalm = view === "calm" || view === "mind";
  return (
    <header className={isCalm ? "app-header" : "app-header primary-header"} dir="ltr">
      {onMenuBack ? <button className="icon-button" type="button" aria-label="بازگشت به وینر" onClick={onMenuBack}><Icon name="left"/></button> :
        view === "mind" ? <a className="icon-button" aria-label="۲۱ روز تمرکز ذهن" {...link(hubUrl({ screen: "day", item: "focus", day: nextFocusDay(ctx.solo.journal), section: "mind" }))}><Icon name="menu" /></a> :
        <button className="icon-button" type="button" aria-label="منو" aria-haspopup="dialog" onClick={() => openSheet("menu")}><Icon name="menu"/></button>}
      {isCalm && <button className="icon-button header-end page-return" type="button" aria-label="بازگشت به صفحهٔ قبل" onClick={()=>ctx.back()}><Icon name="right"/></button>}
      {!isCalm && (
        <>
          <div className="header-brand">
            <a className="wordmark" lang="en" {...link(href("home"))}>WIN<span>EXT</span><small>.app</small></a>
            <button className="icon-button inbox-button" type="button" aria-label="صندوق پیام‌ها" aria-haspopup="dialog" data-unread={ctx.inbox.live && ctx.inbox.items.some(item=>!item.seen) || undefined} onClick={() => openSheet("notifications")}>
              <Icon name="heart" />
            </button>
          </div>
          {onBack ? <button ref={rankRef} className="icon-button header-end rank-button" type="button" aria-label="بستن سطح‌ها" aria-expanded={!closingLevels} aria-controls="level-board" onClick={onBack}><Icon name="rank"/></button> : <a className="icon-button header-end rank-button" {...link(levelsHref ?? "?view=progress&screen=levels&section="+view)} aria-label="سطح‌ها" aria-expanded={false}>
            <Icon name="rank" />
          </a>}
        </>
      )}
    </header>
  );
}
