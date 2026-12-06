import { Icon } from "./Icon";

export function Dock() {
  return (
    <div className="dock" dir="ltr" role="group" aria-label="کنترل‌های اصلی">
      <button className="dock-link" type="button" disabled>
        <Icon name="growth" /><span dir="rtl">پیشرفت</span>
      </button>
      <a className="dock-main" href="./" aria-label="خانهٔ وینکست" aria-current="page">W</a>
      <a className="dock-link" href="?view=activities">
        <Icon name="user" /><span dir="rtl">نظم شخصی</span>
      </a>
    </div>
  );
}
