import { useEffect, useState } from "react";
import { accountApi } from "../account/api";
import { Icon } from "../components/Icon";
import type { DuelLobby, DuelRoom } from "../duels/links";
import portraitA from "../assets/profile/public-portrait.webp";
import portraitB from "../assets/profile/sample-portrait.webp";
import { getCard, matches, type Card } from "./catalog";
import { fa } from "./model";
import { liveDuelUrl } from "./navigation";
import { FavoriteButton, HubLink } from "./ui";

export function DuelCard({ card, room }: { card: Card; room?: DuelRoom }) {
  const sample = card.duel;
  if (!sample) return null;
  const paired = room ? room.status === "paired" : !!sample.guest;
  const host = room ? room.hostName || "سازندهٔ دوئل" : sample.host;
  const guest = room ? room.guestName : sample.guest;
  const label = card.title + "، " + (paired ? "دوئل فعال" : "مشاهده و آمادگی");
  const time = room
    ? room.scheduledAt &&
      new Date(room.scheduledAt).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })
    : sample.time;
  const content = (
    <>
      <img className="duel-photo" src={card.art} alt="" />
      {!room && (
        <span className="duel-tier" dir="ltr">
          <Icon name={sample.level === 1 ? "crown" : "star"} />
          {sample.level}%
        </span>
      )}
      <h2>{card.title}</h2>
      <span className="duel-host">
        {room ? (
          <span className="duel-avatar">
            <Icon name="user" />
          </span>
        ) : (
          <img src={paired ? portraitA : portraitB} alt="" />
        )}
        <span>
          <b dir="rtl">
            {host} {!room && <i className="duel-flag" aria-label="ایران" />}
          </b>
          <small>
            {fa(room?.roundCount ?? sample.rounds)} راند{!room && " · نمونه"}
          </small>
        </span>
      </span>
      <span className="duel-time">
        <Icon name="clock" />
        {time ? (
          <>
            <time>{time}</time> زمان شروع چالش
          </>
        ) : (
          "شروع پس از پیوستن حریف"
        )}
      </span>
      <span className="duel-accept">
        {paired
          ? guest
            ? "پذیرفته شده توسط " + guest
            : "دوئل فعال"
          : room?.seat === "host"
            ? "در انتظار حریف"
            : "پذیرفتن"}{" "}
        {paired && <Icon name="check" />}
      </span>
      {!room && (
        <span className="duel-points">
          <Icon name="star" />
          {fa(sample.points)} امتیاز
        </span>
      )}
    </>
  );
  return (
    <article className="ph-duel-card" data-move={card.id}>
      {room ? (
        <a className="duel-preview" aria-label={label} href={liveDuelUrl(new URLSearchParams({ room: room.id }))}>
          {content}
        </a>
      ) : (
        <HubLink
          className="duel-preview"
          aria-label={label}
          to={{ tab: "duel", screen: paired ? "match" : "prepare", item: card.id }}
        >
          {content}
        </HubLink>
      )}
      <FavoriteButton item={room?.id ?? card.id} title={card.title} icon="bell" />
    </article>
  );
}

export function LiveDuelCards({
  query,
  favorites,
  showEmpty,
}: {
  query: string;
  favorites?: Set<string>;
  showEmpty: boolean;
}) {
  const [rooms, setRooms] = useState<DuelRoom[]>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    let fetching = false;
    async function refresh() {
      if (fetching || document.hidden) return;
      fetching = true;
      try {
        const lobby = await accountApi<DuelLobby>("/duels");
        if (active) {
          setRooms([...lobby.mine, ...(lobby.paired ?? []), ...lobby.open]);
          setError("");
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "دریافت دوئل‌ها ممکن نشد.");
      } finally {
        fetching = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [retry]);
  const cards = rooms?.flatMap((room) => {
    const card = getCard(room.exercise);
    if (
      !card ||
      (favorites && !favorites.has(room.id)) ||
      (query && !matches(query, card.title, room.id, room.hostName ?? "", room.guestName ?? ""))
    )
      return [];
    return [<DuelCard key={room.id} card={card} room={room} />];
  });
  return (
    <>
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            تلاش دوباره
          </button>
        </p>
      )}
      {!error && !rooms && <p role="status">در حال دریافت دوئل‌ها…</p>}
      {cards}
      {!!cards && !cards.length && showEmpty && !error && (
        <p className="ph-empty">
          {favorites ? "دوئل ذخیره‌شده‌ای برای نمایش نیست." : "دوئلی برای نمایش وجود ندارد."}
        </p>
      )}
    </>
  );
}
