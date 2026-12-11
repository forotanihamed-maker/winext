import { Icon } from "./Icon";

export function Dock() {
  return (
    <div className="dock" dir="ltr" role="group" aria-label="کنترل‌های اصلی">
      <button className="dock-link home-bubble" type="button" disabled>
        <Icon name="growth" /><span dir="rtl">پیشرفت</span>
      </button>
      <a className="dock-main home-bubble" href="./" aria-label="خانهٔ وینکست" aria-current="page">
        <span className="dock-letter" aria-hidden="true">W</span>
      </a>
      <a className="dock-link home-bubble" href="?view=activities">
        <Icon name="user" /><span dir="rtl">نظم شخصی</span>
      </a>
    </div>
  );
}
