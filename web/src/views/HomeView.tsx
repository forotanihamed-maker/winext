import { Icon, type IconName } from "../components/Icon";
import { href } from "../lib/preview";
import type { ViewProps } from "../types";
import athlete from "../assets/training-hero.webp";
import earth from "../assets/iran-night.webp";

const paths: { label: string; icon: IconName; to?: string }[] = [
  { label: "رشد ذهنی", icon: "growth", to: href("mind") },
  { label: "نظم شخصی", icon: "list", to: href("personal") },
  { label: "آرامش درون", icon: "lotus", to: href("calm") },
  { label: "ورزش", icon: "run", to: "./practice.html" },
];

export function HomeView({ ctx: { link } }: ViewProps) {
  return (
    <div className="home-view">
      <h1 className="sr-only">خانهٔ وینکست</h1>
      <section className="pathways" aria-label="مسیرهای وینکست">
        <img className="athlete" src={athlete} alt="" fetchPriority="high" />
        <nav className="pathway-list" dir="ltr" aria-label="مسیرها و اهداف">
          {paths.map(({ label, icon, to }) => {
            const content = <>
              <span className="path-icon"><Icon name={icon} /></span>
              <span dir="rtl">{label}</span>
              <Icon name="right" className="path-arrow" />
            </>;
            return to
              ? <a key={label} className="pathway" {...(to === "./practice.html" ? {href:to} : link(to))}>{content}</a>
              : <button key={label} className="pathway" type="button" disabled>{content}</button>;
          })}
          <a className="pathway" href="?view=duels"><span className="path-icon" aria-hidden="true">⚔</span><span>دوئل‌ها</span><Icon name="right" /></a>
          <a className="pathway pathway-cta" href="?view=sample">
            <span dir="rtl">مشاهدهٔ چالش نمونه</span><Icon name="double-right" />
          </a>
        </nav>
      </section>

      <section className="premium-card" aria-labelledby="premium-title">
        <svg className="globe-field" viewBox="0 0 1448 1086" role="img" aria-labelledby="globe-description">
          <title id="globe-description">نقشهٔ ایران با دریای خزر در شمال و خلیج فارس، تنگهٔ هرمز و دریای عمان در جنوب</title>
          <image href={earth} width="1448" height="1086" />
          <g className="sea-labels" direction="ltr" lang="en">
            <path d="M630 252 L652 186 H864" /><circle cx="630" cy="252" r="5" />
            <text x="657" y="175">Caspian Sea</text>
            <path d="M647 733 L589 796 H376" /><circle cx="647" cy="733" r="5" />
            <text x="380" y="784">Persian Gulf</text>
            <path d="M812 747 L838 853 H581" /><circle cx="812" cy="747" r="5" />
            <text x="584" y="841">Strait of Hormuz</text>
            <path d="M968 837 L1002 888 H1190" /><circle cx="968" cy="837" r="5" />
            <text x="1006" y="876">Oman Sea</text>
          </g>
        </svg>
        <h2 id="premium-title">
          <button className="premium-link" type="button" disabled>
            <Icon name="crown" />
            حساب ویژه
          </button>
        </h2>
        <span className="discount"><bdi>۵۰٪</bdi> تخفیف</span>
      </section>
    </div>
  );
}
