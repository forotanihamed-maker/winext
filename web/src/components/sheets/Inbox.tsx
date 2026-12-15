import { useEffect, useRef, useState } from "react";
import { accountApi } from "../../account/api";
import type { Ctx } from "../../types";
import { catalogue, matches } from "../../progress/catalog";
import { hubUrl, liveDuelUrl } from "../../progress/navigation";
import { Icon, type IconName } from "../Icon";
import { type InboxEvent } from "../../lib/useInbox";
import portrait from "../../assets/profile/public-portrait.webp";
import "./inbox.css";

const categories = ["همه موارد", "پیام‌ها", "دعوت‌نامه‌ها", "اعلان‌ها"];
type Row = {
  id: string;
  tab: number;
  icon: IconName;
  title: string;
  body: string;
  link?: string;
  seen?: boolean;
  at?: string;
};
const examples: Row[] = [
  { id: "guide", tab: 1, icon: "learn", title: "پیام از ادمین", body: "به وینکست خوش آمدی. برو سراغ برد بعدی!" },
  {
    id: "club",
    tab: 2,
    icon: "sun",
    title: "دعوت به چالش",
    body: "باشگاه ۵ صبحی‌ها؛ با هم قوی‌تر شروع کنیم.",
    link: hubUrl({ screen: "intro", item: "morning" }),
  },
  { id: "energy", tab: 1, icon: "chat", title: "پیام از دوست", body: "رضا برایت انرژی فرستاده است." },
  { id: "joined", tab: 3, icon: "people", title: "ورود به چالش شما", body: "یک همراه تازه به چالش پیوست." },
  { id: "accepted", tab: 3, icon: "trophy", title: "پذیرش چالش شما", body: "دعوت چالش پذیرفته شد." },
];
function rowOf(e: InboxEvent): Row {
  const actor = e.actorName || "یکی از ورزشکاران";
  const content: Record<InboxEvent["kind"], [number, IconName, string, string]> = {
    energy: [1, "bolt", "پیام از دوست", actor + " برایت انرژی فرستاد."],
    duel_paired: [3, "duel", "پذیرش دوئل", actor + " دوئل تو را پذیرفت."],
    invitation_accepted: [2, "people", "پذیرش دعوت", actor + " دعوت چالش را پذیرفت."],
    challenge_joined: [3, "trophy", "ورود به چالش شما", actor + " به چالش پیوست."],
  };
  const [tab, icon, title, body] = content[e.kind];
  return {
    id: e.id,
    tab,
    icon,
    title,
    body,
    seen: e.seen,
    at: e.createdAt,
    link:
      e.kind === "duel_paired" && e.sourceId ? liveDuelUrl(new URLSearchParams({ room: e.sourceId })) : undefined,
  };
}
type Person = { id: string; name: string };
export function Inbox({ ctx }: { ctx: Ctx }) {
  const { items, live, ready, error, refresh, read } = ctx.inbox;
  const [tab, setTab] = useState(0),
    [query, setQuery] = useState(""),
    [dismissed, setDismissed] = useState(false);
  const [people, setPeople] = useState<Person[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const submitted = useRef(new Set<string>());
  const q = query.trim(),
    search = q.length > 0;
  const rows = (live ? items.map(rowOf) : examples.filter((e) => !(e.id === "club" && dismissed))).filter(
    (r) => !search && (!tab || r.tab === tab)
  );
  const unread = rows
    .filter((r) => r.seen === false)
    .map((r) => r.id)
    .join(",");
  useEffect(() => {
    if (!unread || submitted.current.has(unread)) return;
    submitted.current.add(unread);
    void read(unread.split(","));
  }, [unread, read]);
  useEffect(() => {
    let active = true;
    if (!live || q.length < 2) return;
    const timer = setTimeout(async () => {
      try {
        const result = await accountApi<{ people: Person[] }>("/me/inbox/people?q=" + encodeURIComponent(q));
        if (active) setPeople(result.people);
      } catch (e) {
        if (active) setMessage(e instanceof Error ? e.message : "جست‌وجو ممکن نشد.");
      }
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, live]);
  const found = live ? people : search && matches(q, "رضا", "reza") ? [{ id: "sample", name: "رضا" }] : [];
  const challenges = search
    ? catalogue.filter((c) => c.type === "challenge" && matches(q, c.title, c.keywords))
    : [];
  async function energy(person: Person) {
    if (!live) {
      setMessage("ارسال انرژی به " + person.name + " در نسخهٔ آنلاین با حساب کاربری انجام می‌شود.");
      return;
    }
    setBusy(true);
    try {
      await accountApi("/me/inbox/energy", "POST", { recipient: person.id });
      setMessage("انرژی امروزت برای " + person.name + " ثبت شد.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "ارسال انرژی ممکن نشد.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="winext-inbox" dir="rtl">
      <nav aria-label="دسته‌های صندوق" dir="ltr">
        {categories.map((name, i) => (
          <button type="button" key={name} onClick={() => setTab(i)} aria-pressed={tab === i}>
            <Icon name={i === 0 ? "bell" : i === 1 ? "chat" : i === 2 ? "people" : "star"} />
            {name}
          </button>
        ))}
      </nav>
      <label className="inbox-search">
        <Icon name="search" />
        <input
          type="search"
          aria-label="جست‌وجوی کاربران و چالش‌ها"
          placeholder="جست‌وجو در کاربران و چالش‌ها…"
          value={query}
          maxLength={80}
          onChange={(e) => {
            setQuery(e.target.value);
            setPeople([]);
            setMessage("");
          }}
        />
      </label>
      {!live && <small className="inbox-sample">پیش‌نمایش صندوق</small>}
      {found.map((p) => (
        <article className="inbox-person" key={p.id}>
          {!live ? <img src={portrait} alt="" /> : <Icon name="user" />}
          <b>{p.name}</b>
          <button aria-label={"ارسال انرژی به " + p.name} disabled={busy} onClick={() => void energy(p)}>
            <Icon name="bolt" />
          </button>
        </article>
      ))}
      {challenges.map((c) => (
        <a className="inbox-row" key={c.id} {...ctx.link(hubUrl({ screen: "intro", item: c.id }))}>
          <Icon name="target" />
          {c.title}
          <Icon name="left" />
        </a>
      ))}
      {rows.map((r) => (
        <article className="inbox-row" key={r.id}>
          {!live && r.id === "guide" ? (
            <span className="inbox-mark" lang="en">
              W
            </span>
          ) : (
            <Icon name={r.icon} />
          )}
          <div>
            <h4>{r.title}</h4>
            {r.at && <time dateTime={r.at}>{new Date(r.at).toLocaleDateString("fa-IR")}</time>}
            <p>{r.body}</p>
            {r.link &&
              (live ? (
                <a href={r.link}>مشاهدهٔ دوئل</a>
              ) : (
                <div className="inbox-buttons">
                  <a {...ctx.link(r.link)}>مشاهدهٔ دعوت</a>
                  <button type="button" onClick={() => setDismissed(true)}>
                    رد کردن
                  </button>
                </div>
              ))}
          </div>
        </article>
      ))}
      {live && !ready && <p role="status">در حال دریافت صندوق…</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            onClick={() => {
              submitted.current.clear();
              void refresh();
              void read(unread.split(",").filter(Boolean));
            }}
          >
            تلاش دوباره
          </button>
        </p>
      )}
      {!rows.length && !found.length && !challenges.length && ready && !error && (
        <p>{search ? "نتیجه‌ای پیدا نشد." : "در این بخش پیامی ندارید."}</p>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
