import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { AppHeader } from "../components/AppHeader";
import { href } from "../lib/preview";
import type { ViewProps } from "../types";

const activities = {
  D: { label: "نظم شخصی", view: "routines", icon: "list" },
  I: { label: "دویدن", view: null, icon: "run" },
  S: { label: "آرامش درونی", view: "calm", icon: "lotus" },
  C: { label: "رشد ذهنی", view: "mind", icon: "growth" },
} as const;
type Shortcut = keyof typeof activities;
const tileOrder: Shortcut[] = ["D", "S", "I", "C"];
const letterOrder: Shortcut[] = ["D", "I", "S", "C"];

export function OrganizationView({ ctx }: ViewProps) {
  const [lit, setLit] = useState<Shortcut | null>(null);
  const timeout = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  const day = new URLSearchParams(location.search).get("day");
  const suffix = day ? "&day=" + encodeURIComponent(day) : "";

  function highlight(key: Shortcut) {
    window.clearTimeout(timeout.current);
    setLit(key);
    timeout.current = window.setTimeout(() => setLit(null), key === "D" ? 5000 : 3000);
  }

  return (
    <div className="activity-page">
      <AppHeader ctx={ctx} />
      <h1 className="sr-only">فعالیت‌های نظم شخصی</h1>
      <nav className="activity-grid" aria-label="حوزه‌های فعالیت" dir="ltr">
        {tileOrder.map(key => {
          const { label, icon, view } = activities[key];
          const tile = { className: "activity-tile activity-" + key, "data-lit": lit === key || undefined };
          const content = <><Icon name={icon} /><span dir="rtl">{label}</span><Icon name="right" /></>;
          if (!view) return <button key={key} type="button" {...tile} disabled>{content}</button>;
          const to = href(view) + (view === "routines" ? suffix : "");
          return <a key={key} {...tile} {...ctx.link(to)}>{content}</a>;
        })}
      </nav>
      <div className="winner-entry">
        <a className="icon-button" aria-label="باز کردن وینر" title="وینر" {...ctx.link(href("personal") + suffix)}>
          <Icon name="left" />
        </a>
      </div>
      <div className="activity-letters" dir="ltr" role="group" aria-label="روشن کردن کادر فعالیت">
        {letterOrder.map((key, index) => (
          <button key={key} type="button" aria-label={key + "، " + activities[key].label}
            aria-pressed={lit === key} style={{ backgroundPositionX: index * 100 / 3 + "%" }}
            onClick={() => highlight(key)} />
        ))}
      </div>
      <div className="activity-tools" dir="ltr">
        <button className="icon-button" type="button" disabled aria-label="همنورد من"><Icon name="people" /></button>
        <button className="icon-button" type="button" disabled aria-label="رکوردها">R</button>
      </div>
      <div className="activity-current" aria-current="page"><Icon name="user" />نظم شخصی<Icon name="right" /></div>
    </div>
  );
}
