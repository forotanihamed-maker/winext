import { Icon } from "./Icon";

export function Dock() {
  return (
    <div className="dock" dir="ltr" role="group" aria-label="کنترل‌های اصلی">
      <button className="dock-link home-bubble" type="button" disabled>
        <Icon name="growth" /><span dir="rtl">پیشرفت</span>
      </button>
      <a className="dock-main home-bubble" href="./" aria-label="خانهٔ وینکست" aria-current="page">
        <svg className="dock-letter" viewBox="0 0 136 89" aria-hidden="true" focusable="false">
          <path fill="currentColor" stroke="none" d="M0 0h19l22 66L59 0h18l21 66 19-66h19l-26 89H87L68 29 47 89H26Z"/>
        </svg>
      </a>
      <a className="dock-link home-bubble" href="?view=activities">
        <Icon name="user" /><span dir="rtl">نظم شخصی</span>
      </a>
    </div>
  );
}
