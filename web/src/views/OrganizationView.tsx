import type { CSSProperties } from "react";
import { Icon } from "../components/Icon";
import type { IconName } from "../components/Icon";
import { href } from "../lib/preview";
import type { SheetName, ViewProps } from "../types";

const DISC: { sheet: SheetName; letter: string; label: string; tone: string }[] = [
  { sheet: "disc-d", letter: "D", label: "رهبری", tone: "var(--lime)" },
  { sheet: "disc-i", letter: "I", label: "ارتباط", tone: "var(--orange)" },
  { sheet: "disc-s", letter: "S", label: "همراهی", tone: "var(--mint)" },
  { sheet: "disc-c", letter: "C", label: "دقت", tone: "var(--lilac)" },
];

const LINKS: { to?: string; sheet: SheetName; tile: string; icon: IconName; label: string }[] = [
  { to: href("calm"), sheet: "personal", tile: "path-calm", icon: "lotus", label: "آرامش درونی" },
  { to: href("personal"), sheet: "personal", tile: "path-account", icon: "list", label: "نظم شخصی" },
  { to: href("mind"), sheet: "mind", tile: "path-mind", icon: "growth", label: "رشد ذهنی" },
  { sheet: "run", tile: "path-run", icon: "run", label: "دویدن" },
];

export function OrganizationView({ ctx }: ViewProps) {
  const { openSheet, link } = ctx;

  return (
    <div className="organization-view inner-view">
      <h1 className="sr-only">نظم شخصی</h1>
      <div className="organization-grid" dir="ltr">
        {LINKS.map((item) => {
          const content = (
            <>
              <Icon name={item.icon} />
              <span dir="rtl">{item.label}</span>
              <Icon name="right" className="path-arrow" />
            </>
          );
          return item.to ? (
            <a key={item.label} className={`organization-link ${item.tile}`} {...link(item.to)}>
              {content}
            </a>
          ) : (
            <button
              key={item.label}
              className={`organization-link ${item.tile}`}
              type="button"
              aria-haspopup="dialog"
              onClick={() => openSheet(item.sheet)}
            >
              {content}
            </button>
          );
        })}
      </div>
      <section className="disc-card" aria-labelledby="disc-title">
        <h2 id="disc-title">الگوهای رفتاری DISC</h2>
        <div className="disc-grid" dir="ltr">
          {DISC.map((item) => (
            <button
              key={item.sheet}
              type="button"
              aria-haspopup="dialog"
              style={{ "--disc": item.tone } as CSSProperties}
              onClick={() => openSheet(item.sheet)}
            >
              <b>{item.letter}</b>
              <span dir="rtl">{item.label}</span>
            </button>
          ))}
        </div>
      </section>
      <div className="organization-actions" dir="ltr">
        <button
          className="secondary-button"
          type="button"
          aria-haspopup="dialog"
          onClick={() => openSheet("people")}
        >
          <Icon name="people" />
          <span dir="rtl">همراهان</span>
        </button>
        <button
          className="secondary-button"
          type="button"
          aria-haspopup="dialog"
          onClick={() => openSheet("reports")}
        >
          <Icon name="growth" />
          <span dir="rtl">گزارش‌ها</span>
        </button>
      </div>
    </div>
  );
}
