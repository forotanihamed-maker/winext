import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { Dock } from "../components/Dock";
import { PersonalChallenges } from "../progress/PersonalChallenges";
import { AppHeader } from "../components/AppHeader";
import { href } from "../lib/preview";
import type { ViewProps } from "../types";

const activities = {
  D: { label: "نظم شخصی", view: "routines" },
  I: { label: "دویدن", view: "run" },
  S: { label: "آرامش درونی", view: "calm" },
  C: { label: "رشد ذهنی", view: "mind" },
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
      <div className="activity-overview">
        <AppHeader ctx={ctx} />
        <h1 className="sr-only">فعالیت‌های نظم شخصی</h1>
        <nav className="activity-grid" aria-label="حوزه‌های فعالیت" dir="ltr">
          {tileOrder.map(key => {
            const { label, view } = activities[key];
            const tile = { className: "activity-tile activity-" + key, "data-lit": lit === key || undefined };
            const content = <><span className="activity-art" aria-hidden="true"/><span dir="rtl">{label}</span><Icon name="right" /></>;
            const to = href(view) + (view === "routines" ? suffix : "");
            return <a key={key} {...tile} {...ctx.link(to)}>{content}</a>;
          })}
        </nav>
        <div className="activity-challenges" dir="rtl">{ctx.view === "activities" && <PersonalChallenges date={day ?? undefined}/>}</div>
        <div className="winner-entry">
          <a className="icon-button" aria-label="باز کردن وینر" title="وینر" {...ctx.link(href("personal") + suffix)}>
            <Icon name="left" />
          </a>
        </div>
      </div>
      <div className="activity-letters" dir="ltr" role="group" aria-label="روشن کردن کادر فعالیت">
        {letterOrder.map((key, index) => (
          <button key={key} type="button" aria-label={key + "، " + activities[key].label}
            aria-pressed={lit === key} style={{ backgroundPositionX: index * 100 / 3 + "%" }}
            onClick={() => highlight(key)} />
        ))}
      </div>
      <div className="activity-tools" dir="ltr">
        <button className="icon-button" type="button" disabled aria-label="همنورد من"><span className="activity-partners" aria-hidden="true"/></button>
        <button className="icon-button" type="button" disabled aria-label="رکوردها">R</button>
      </div>
      {ctx.view === "activities" && <Dock link={ctx.link} view="activities"/>}
    </div>
  );
}
