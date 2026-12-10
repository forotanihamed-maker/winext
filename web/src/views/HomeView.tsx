import { useState } from "react";
import { Icon, type IconName } from "../components/Icon";
import { href, type View } from "../lib/preview";
import { GoalEditor } from "../personal/Editors";
import { commit, dayKey, monthKey, newGoal, type Goal } from "../personal/planner";
import type { ViewProps } from "../types";
import athlete from "../assets/training-hero.webp";
import earth from "../assets/iran-night.webp";

const paths: { label: string; icon: IconName; to: View | "goals" }[] = [
  { label: "رشد ذهنی", icon: "growth", to: "mind" },
  { label: "اهداف", icon: "calendar-check", to: "goals" },
  { label: "آرامش درونی", icon: "lotus-outline", to: "calm" },
  { label: "ورزش", icon: "sprint", to: "run" },
];

// Light positions are in the artwork's own coordinates so they follow the map on rotation.
const lights = [
  [390, 235], [495, 381], [588, 379], [757, 367], [928, 368],
  [555, 424], [718, 469], [756, 548], [851, 559], [949, 567],
  [694, 611], [845, 650], [905, 676], [1018, 776],
];

function HomeGlobe() {
  const [showSeas, setShowSeas] = useState(true);
  return (
    <button className="globe-toggle" type="button" aria-label="نمایش نام دریاها و تنگهٔ هرمز"
      aria-pressed={showSeas} onClick={() => setShowSeas(!showSeas)}>
      <svg className="globe-field" viewBox="0 0 1448 1086" role="img" aria-labelledby="globe-description">
        <title id="globe-description">نقشهٔ ایران با دریای خزر در شمال و خلیج فارس، تنگهٔ هرمز و دریای عمان در جنوب</title>
        <defs>
          <radialGradient id="green-light">
            <stop stopColor="#f8ffc9" />
            <stop offset=".14" stopColor="#d2ff54" />
            <stop offset=".38" stopColor="#83ff22" stopOpacity=".58" />
            <stop offset="1" stopColor="#21fe49" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="limb-light" x2="0" y2="1">
            <stop stopColor="#ddfcff" />
            <stop offset="1" stopColor="#42bdff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <image href={earth} width="1448" height="1086" />
        <path className="globe-arc" d="M30 695 A690 685 0 0 1 1410 695" pathLength="100" />
        <g fill="url(#green-light)" stroke="none">
          {lights.map(([x, y], i) => <circle className="map-light" key={x + "-" + y} cx={x} cy={y} r={i % 3 === 0 ? 23 : 17}
            style={{ animationDelay: -(i * 1.93) + "s" }} />)}
        </g>
        {showSeas && <g className="sea-labels" direction="ltr" lang="en">
          <path d="M572 228 L598 164 H803" /><circle cx="572" cy="228" r="5" />
          <text x="600" y="148">Caspian Sea</text>
          <path d="M572 755 L524 822 H310" /><circle cx="572" cy="755" r="5" />
          <text x="315" y="807">Persian Gulf</text>
          <path d="M792 775 L755 828" /><circle cx="792" cy="775" r="5" />
          <text className="strait-label" x="588" y="861">Strait of Hormuz</text>
          <path d="M920 888 L975 928 H1187" /><circle cx="920" cy="888" r="5" />
          <text x="1018" y="912">Oman Sea</text>
        </g>}
      </svg>
    </button>
  );
}

export function HomeView({ ctx }: ViewProps) {
  const [draft, setDraft] = useState<{ day: string; goal: Goal } | null>(null);
  function openGoals() {
    const day = dayKey(new Date());
    setDraft({ day, goal: newGoal(monthKey(day)) });
  }

  return (
    <div className="home-view">
      <h1 className="sr-only">خانهٔ وینکست</h1>
      <section className="pathways" aria-label="مسیرهای وینکست">
        <div className="home-portrait">
          <img className="athlete athlete-banner" src={athlete} alt="" fetchPriority="high" />
        </div>
        <nav className="pathway-list" dir="ltr" aria-label="مسیرها و اهداف">
          {paths.map(({ label, icon, to }) => {
            const content = <>
              <span className="path-icon"><Icon name={icon} className={icon} /></span>
              <span dir="rtl">{label}</span>
              <Icon name="right" className="path-arrow" />
            </>;
            return to === "goals"
              ? <button type="button" key={to} className="pathway" aria-haspopup="dialog" onClick={openGoals}>{content}</button>
              : <a key={to} className="pathway" {...ctx.link(href(to))}>{content}</a>;
          })}
          <a className="pathway pathway-cta" {...ctx.link(href("routines"))}>
            <span dir="rtl">نظم شخصی</span><Icon name="double-right" />
          </a>
        </nav>
      </section>

      <section className="premium-card" aria-labelledby="premium-title">
        <HomeGlobe />
        <h2 id="premium-title">
          <button className="premium-link" type="button" disabled>
            <Icon name="crown" />
            حساب ویژه
          </button>
        </h2>
        <span className="level-flag">
          <span className="sr-only">سطح </span>
          <bdi dir="ltr" lang="en">{ctx.state.levelPercent}%</bdi>
        </span>
      </section>

      {draft && <GoalEditor goal={draft.goal} day={draft.day} canMark={false} marked={false}
        close={() => setDraft(null)} save={async goal => {
          try { await commit(goal); } catch { return false; }
          ctx.announce("هدف در وینر ذخیره شد.");
          return true;
        }}>
        <a className="home-goals-link" {...ctx.link(href("personal") + "&day=" + draft.day)}>مشاهدهٔ اهداف ماهانه در وینر</a>
      </GoalEditor>}
    </div>
  );
}
