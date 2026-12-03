import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Icon } from "../components/Icon";
import type { IconName } from "../components/Icon";
import { asset } from "../lib/preview";
import type { ViewProps } from "../types";

const TABS: { id: string; label: string; icon: IconName }[] = [
  { id: "store", label: "فروشگاه", icon: "bag" },
  { id: "challenges", label: "چالش‌ها", icon: "growth" },
  { id: "duel", label: "دوئل", icon: "duel" },
];

const SEARCH_TEXT: Record<string, string> = {
  store: "فروشگاه حساب ویژه وینکست",
  challenges: "دومینوی موفقیت عادت روزانه چالش",
  duel: "دوئل چالش هفتگی رقابت",
};

export function ProgressView({ ctx }: ViewProps) {
  const { openSheet } = ctx;
  const [tab, setTab] = useState("challenges");
  const [query, setQuery] = useState("");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const hidden = query !== "" && !SEARCH_TEXT[tab].includes(query);

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    let next = event.key === "ArrowLeft" ? index - 1 : index + 1;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = TABS.length - 1;
    next = (next + TABS.length) % TABS.length;
    setTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className="progress-view inner-view">
      <h1 className="sr-only">پیشرفت</h1>
      <label className="search-field">
        <Icon name="search" />
        <input
          type="search"
          aria-label="جستجو در پیشرفت"
          placeholder="جستجو"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="progress-tabs" role="tablist" aria-label="بخش‌های پیشرفت" dir="ltr">
        {TABS.map((item, index) => (
          <button
            key={item.id}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            id={`${item.id}-tab`}
            role="tab"
            type="button"
            aria-selected={tab === item.id}
            aria-controls={`${item.id}-panel`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      {tab === "challenges" && (
        <div id="challenges-panel" role="tabpanel" aria-labelledby="challenges-tab" tabIndex={0}>
          {!hidden && (
            <article className="domino-card">
              <img src={asset("domino.webp")} width={900} height={600} alt="" />
              <div className="domino-copy">
                <span className="premium-badge" dir="ltr" lang="en">
                  <Icon name="crown" /> Premium
                </span>
                <h2>دومینوی موفقیت</h2>
                <p>با کارهای کوچک، عادت‌های پایدار بسازید.</p>
                <button
                  className="primary-button"
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => openSheet("domino")}
                >
                  شروع چالش
                </button>
              </div>
            </article>
          )}
        </div>
      )}
      {tab === "store" && (
        <div id="store-panel" role="tabpanel" aria-labelledby="store-tab" tabIndex={0}>
          {!hidden && (
            <article className="progress-summary">
              <Icon name="bag" />
              <h2>حساب ویژه وینکست</h2>
              <p>دسترسی به برنامه‌های تمرکز و چالش‌های ویژه</p>
              <button
                type="button"
                className="primary-button"
                aria-haspopup="dialog"
                onClick={() => openSheet("premium")}
              >
                مشاهده مزایا
              </button>
            </article>
          )}
        </div>
      )}
      {tab === "duel" && (
        <div id="duel-panel" role="tabpanel" aria-labelledby="duel-tab" tabIndex={0}>
          {!hidden && (
            <article className="progress-summary">
              <Icon name="duel" />
              <h2>دوئل هفتگی</h2>
              <p>یک هدف مشترک انتخاب کنید و هفت روز تمرین کنید.</p>
              <button
                type="button"
                className="primary-button"
                aria-haspopup="dialog"
                onClick={() => openSheet("duel")}
              >
                مشاهده دوئل
              </button>
            </article>
          )}
        </div>
      )}
      {hidden && (
        <p className="empty-search" role="status">
          نتیجه‌ای پیدا نشد.
        </p>
      )}
      <div className="progress-actions">
        <button
          className="icon-button add-button"
          type="button"
          aria-label="ساخت چالش"
          aria-haspopup="dialog"
          onClick={() => openSheet("create")}
        >
          <Icon name="plus" />
        </button>
        <button
          className="secondary-button"
          type="button"
          aria-haspopup="dialog"
          onClick={() => openSheet("people")}
        >
          <Icon name="people" />
          حرفه‌ای‌ها
        </button>
      </div>
    </div>
  );
}
