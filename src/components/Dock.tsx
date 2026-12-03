import { Icon } from "./Icon";

export function Dock() {
  return (
    <div className="dock" dir="ltr" role="group" aria-label="کنترل‌های اصلی">
      <button className="dock-link" type="button" disabled>
        <Icon name="growth" /><span dir="rtl">پیشرفت</span>
      </button>
      <button className="dock-main" type="button" aria-label="حساب وینکست" disabled>W</button>
      <button className="dock-link" type="button" disabled>
        <Icon name="user" /><span dir="rtl">نظم شخصی</span>
      </button>
    </div>
  );
}
