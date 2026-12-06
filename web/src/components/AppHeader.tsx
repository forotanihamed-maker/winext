import { Icon } from "./Icon";
import { href } from "../lib/preview";
import type { Ctx } from "../types";

export function AppHeader({ ctx }: { ctx: Ctx }) {
  const { view, state, save, openSheet, announce, link } = ctx;
  const isCalm = view !== "home";

  function toggleFavorite() {
    save("favorite", !state.favorite);
    announce(state.favorite ? "وینکست از علاقه‌مندی‌ها حذف شد." : "وینکست به علاقه‌مندی‌ها اضافه شد.");
  }

  return (
    <header className="app-header" dir="ltr">
      <button
        className="icon-button"
        type="button"
        aria-label="منو"
        aria-haspopup="dialog"
        onClick={() => openSheet("menu")}
      >
        <Icon name="menu" />
      </button>
      {!isCalm && (
        <div className="header-brand">
          <a className="wordmark" lang="en" {...link(href("home"))}>
            WIN<span>EXT</span>
            <small>.app</small>
          </a>
          {view === "home" && (
            <button
              className="icon-button favorite-button"
              type="button"
              aria-label="علاقه‌مندی"
              aria-pressed={state.favorite}
              onClick={toggleFavorite}
            >
              <Icon name="heart" />
            </button>
          )}
        </div>
      )}
      {!isCalm && (
        <button
          className="icon-button header-end rank-button"
          type="button"
          aria-label="سطح‌ها"
          disabled
        >
          <Icon name="rank" />
        </button>
      )}
      {isCalm && (
        <button
          className="icon-button header-end bell-button"
          type="button"
          aria-label="اعلان‌ها"
          aria-haspopup="dialog"
          onClick={() => openSheet("notifications")}
        >
          <Icon name="bell" />
          {!state.notificationsRead && <span className="unread-dot" aria-hidden="true" />}
        </button>
      )}
    </header>
  );
}
