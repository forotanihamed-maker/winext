import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { href } from "../lib/preview";
import type { Ctx } from "../types";

// Start fetching the lazy view during the press, without delaying navigation.
function prepareProgress() {
  void import("../views/ProgressView").catch(() => {});
}

export function Dock({ link, view }: Pick<Ctx,"link"|"view">) {
  return createPortal(<div className="primary-bar">
    <nav className="dock primary-dock" dir="ltr" aria-label="کنترل‌های اصلی">
      <a className="dock-link home-bubble" aria-current={view === "progress" ? "page" : undefined}
        onPointerDown={prepareProgress} onFocus={prepareProgress} {...link(href("progress"))}>
        <Icon name="growth" /><span dir="rtl">پیشرفت</span>
      </a>
      <a className="dock-main home-bubble" {...link(href("home"))} aria-label="خانهٔ وینکست" aria-current={view === "home" ? "page" : undefined}>
        <svg className="dock-letter" viewBox="0 0 136 89" aria-hidden="true" focusable="false">
          <path fill="currentColor" stroke="none" d="M0 0h19l22 66L59 0h18l21 66 19-66h19l-26 89H87L68 29 47 89H26Z"/>
        </svg>
      </a>
      <a className="dock-link home-bubble" aria-current={view === "activities" ? "page" : undefined} {...link(href("activities"))}>
        <Icon name="user" /><span dir="rtl">نظم شخصی</span>
      </a>
    </nav>
  </div>, document.body);
}
