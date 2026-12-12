import { useState } from "react";
import { Icon, type IconName } from "../components/Icon";
import { href, type View } from "../lib/preview";
import { ProfileLink } from "../profile/ProfileLink";
import type { ViewProps } from "../types";
import athlete from "../assets/training-hero.webp";
import earth from "../assets/iran-night.webp";

const paths: { label: string; icon: IconName; to: View }[] = [
  { label: "رشد ذهنی", icon: "growth", to: "mind" },
  { label: "نظم شخصی", icon: "calendar-check", to: "routines" },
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
  const [showSeas, setShowSeas] = useState(false);
  return (
    <button className="globe-toggle" type="button" aria-label="نمایش مرز نورانی ایران و نام دریاها و تنگهٔ هرمز"
      aria-pressed={showSeas} onClick={() => setShowSeas(!showSeas)}>
      <svg className="globe-field" viewBox="0 0 1448 1086" role="img" aria-labelledby="globe-description">
        <title id="globe-description">نقشهٔ ایران با دریای خزر در شمال و خلیج فارس، تنگهٔ هرمز و دریای عمان در جنوب</title>
        <defs>
          <path id="iran-border" pathLength="100" d="M356,158 366,160 376,172 386,174 386,188 394,188 400,194 424,194 424,190 442,188 448,178 462,178 468,168 482,170
            488,168 488,164 502,160 506,162 508,178 520,180 520,188 510,196 510,216 516,220 528,220 538,212 542,220 540,242
            544,264 560,266 564,272 594,272 604,282 604,288 632,290 642,300 676,298 678,294 698,294 710,286 720,286 730,274
            730,262 746,254 756,242 778,242 790,234 808,234 816,224 844,230 854,242 868,242 876,248 904,254 910,258 912,266
            924,270 928,278 948,280 956,290 974,296 996,296 1008,314 1004,340 1010,358 1014,360 1014,370 1000,380 1002,404 994,406
            984,418 984,436 998,444 996,452 986,460 986,470 998,476 998,494 1008,508 1012,508 1016,528 1036,530 1040,536 1060,540
            1062,560 1062,570 1054,574 1048,584 1048,594 1042,594 1024,618 1024,634 1038,638 1038,650 1050,668 1064,668 1064,672 1070,674
            1088,674 1102,706 1104,720 1120,730 1120,746 1114,750 1098,748 1090,756 1080,756 1070,762 1066,774 1056,776 1056,790 1050,792
            1050,818 1046,822 1012,818 1008,812 954,810 940,804 910,808 900,800 884,800 878,794 864,794 846,784 834,744 818,730
            804,730 750,756 732,754 718,744 708,744 686,734 676,724 662,722 660,714 652,710 652,704 638,698 638,694 624,696
            622,688 606,684 602,662 592,656 592,646 580,642 582,622 576,616 576,608 564,604 560,592 552,588 530,592 524,584
            514,584 508,594 494,594 484,582 474,562 474,554 466,550 464,522 456,516 444,496 436,490 424,490 420,478 412,474
            408,466 398,466 398,462 394,462 392,450 380,438 376,420 368,416 370,396 376,382 382,380 384,362 378,354 378,346
            362,336 362,330 344,316 344,302 328,280 334,272 336,242 320,232 320,222 316,218 320,204 336,194 336,168 354,166Z" />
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
        {showSeas && <>
          <g className="iran-halo" aria-hidden="true">
            <use href="#iran-border" className="iran-halo-base" />
            <use href="#iran-border" className="iran-halo-trace" />
          </g>
          <g className="sea-labels" direction="ltr" lang="en">
          <path d="M572 228 L598 164 H803" /><circle cx="572" cy="228" r="5" />
          <text x="600" y="148">Caspian Sea</text>
          <path d="M572 755 L524 822 H310" /><circle cx="572" cy="755" r="5" />
          <text x="315" y="807">Persian Gulf</text>
          <path d="M792 775 L755 828" /><circle cx="792" cy="775" r="5" />
          <text className="strait-label" x="588" y="861">Strait of Hormuz</text>
          <path d="M920 888 L975 928 H1187" /><circle cx="920" cy="888" r="5" />
          <text x="1018" y="912">Oman Sea</text>
          </g>
        </>}
      </svg>
    </button>
  );
}

export function HomeView({ ctx }: ViewProps) {

  return (
    <div className="home-view">
      <h1 className="sr-only">خانهٔ وینکست</h1>
      <section className="pathways" aria-label="مسیرهای وینکست">
        <ProfileLink section="public" className="home-portrait" aria-label="مشاهدهٔ پروفایل عمومی">
          <img className="athlete athlete-banner" src={athlete} alt="" fetchPriority="high" />
        </ProfileLink>
        <nav className="pathway-list" dir="ltr" aria-label="مسیرها و اهداف">
          {paths.map(({ label, icon, to }) => (
            <a key={to} className="pathway" {...ctx.link(href(to))}>
              <span className="path-icon"><Icon name={icon} className={icon} /></span>
              <span dir="rtl">{label}</span>
              <Icon name="right" className="path-arrow" />
            </a>
          ))}
          <a className="pathway pathway-cta home-bubble" {...ctx.link(href("goals"))}>
            <span dir="rtl">اهداف</span><Icon name="double-right" />
          </a>
        </nav>
      </section>

      <section className="premium-card" aria-labelledby="premium-title">
        <HomeGlobe />
        <h2 id="premium-title">
          <a className="premium-link" {...ctx.link("?view=progress&screen=membership&section=home")}>
            <Icon name="crown" />
            حساب ویژه
          </a>
        </h2>
        <span className="level-flag">
          <span className="sr-only">سطح </span>
          <bdi dir="ltr" lang="en">{ctx.state.levelPercent}%</bdi>
        </span>
      </section>

    </div>
  );
}
