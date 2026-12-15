import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { Dock } from "../components/Dock";
import { PersonalChallenges } from "../progress/PersonalChallenges";
import { AppHeader } from "../components/AppHeader";
import { requestedDay } from "../personal/planner";
import { useDiscActivity } from "../personal/useDiscActivity";
import partnersArt from "../assets/planner/partners.jpg";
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
  const day = requestedDay();
  const completed = useDiscActivity(day, ctx.view==="activities");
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
        <div className="activity-challenges" dir="rtl">{ctx.view === "activities" && <PersonalChallenges date={day ?? undefined} cards/>}</div>
        <div className="winner-entry">
          <a className="icon-button" aria-label="باز کردن وینر" title="وینر" {...ctx.link(href("personal") + suffix)}>
            <Icon name="left" />
          </a>
        </div>
      </div>
      <div className="activity-letters" dir="ltr" role="group" aria-label="روشن کردن کادر فعالیت">
        {letterOrder.map((key, index) => (
          <button key={key} type="button" aria-label={key + "، " + activities[key].label}
            data-complete={completed[key]} aria-description={completed[key]?"فعالیت این روز انجام شد":"فعالیت این روز ثبت نشده"} aria-pressed={lit === key} style={{ backgroundPositionX: index * 100 / 3 + "%" }}
            onClick={() => highlight(key)} />
        ))}
      </div>
      <div className="activity-tools" dir="ltr">
        <button className="icon-button" type="button" onClick={() => ctx.go(href("companions"))} aria-label="همنورد من">
          <svg className="activity-partners" viewBox="19 8 286 322" aria-hidden="true" focusable="false">
            <defs>
              <filter id="disc-partners-palette" colorInterpolationFilters="sRGB">
                {/* Map the two inks of the supplied artwork to the blue and lime DISC palette. */}
                <feColorMatrix type="matrix" values=".64 0 .12 0 0   .75 0 .65 0 0   -.12 0 1.02 0 0   0 0 0 1 0" />
              </filter>
            </defs>
            <image href={partnersArt} width="334" height="352" filter="url(#disc-partners-palette)" />
          </svg>
        </button>
        <button className="icon-button page-return" type="button" aria-label="بازگشت به صفحهٔ قبل" onClick={()=>ctx.back()}><Icon name="right"/></button>
        <button className="icon-button" type="button" onClick={() => ctx.go(href("records"))} aria-label="رکوردها">R</button>
      </div>
      {ctx.view === "activities" && <Dock link={ctx.link} view="activities"/>}
    </div>
  );
}
