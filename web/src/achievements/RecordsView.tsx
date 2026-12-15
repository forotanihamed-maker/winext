import { useEffect, useRef, useState, type FormEvent } from "react";
import { accountApi, hasAccountSession } from "../account/api";
import { AppHeader } from "../components/AppHeader";
import { Icon } from "../components/Icon";
import { faNumber } from "../lib/preview";
import type { ViewProps } from "../types";
import { ActivityLinks, Art } from "./ActivityLinks";
import { activitySignIn, uploadEvidence } from "./api";
import "./achievements.css";

const scopes = {
  mine: { title: "رکوردهای من", detail: "بهترین تلاش‌هایت، مسیر موفقیت را می‌سازند" },
  friends: { title: "رکوردهای دوستان", detail: "رکوردهای دوستانت را ببین و مقایسه کن" },
  iran: { title: "رکوردهای ملی", detail: "بهترین‌ها در سطح کشور" },
  world: { title: "رکوردهای جهانی", detail: "بهترین‌های دنیا در مسیر پیشرفت" },
} as const;
type Scope = keyof typeof scopes;
const events = {
  swim: { label: "شنا", title: "شنا در یک دقیقه", unit: "تکرار" },
  pushup: { label: "پوش آپ", title: "پوش آپ", unit: "تکرار" },
  run: { label: "دویدن", title: "دویدن", unit: "متر" },
  squat: { label: "اسکات", title: "اسکات", unit: "تکرار" },
  crunch: { label: "کرانچ", title: "کرانچ", unit: "تکرار" },
  pullup: { label: "بارفیکس", title: "بارفیکس", unit: "تکرار" },
} as const;
type EventKey = keyof typeof events;
type RecordRow = {
  id?: string;
  rank?: number;
  own?: boolean;
  name: string | null;
  iran: boolean;
  region?: string;
  event: EventKey;
  value: number;
  decision: boolean | null;
  createdAt: string;
};
type Results = { items: RecordRow[]; own: RecordRow | null; reviewAllowed?: boolean };
const zero: Results = { items: [], own: null };
const date = new Intl.DateTimeFormat("fa-IR", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Tehran",
});
const displayDate = (value: string) => date.format(new Date(value));

function examples(scope: Scope, event: EventKey): Results {
  const keys: EventKey[] =
    scope === "mine" ? ["pushup", "run", "squat", "pullup"] : Array.from({ length: 5 }, () => event);
  const stats = {
    swim: [63, 56, 48, 42, 37],
    pushup: [82, 71, 66, 59, 48],
    run: [6400, 5650, 4850, 4200, 3700],
    squat: [126, 112, 97, 86, 75],
    crunch: [67, 60, 55, 50, 45],
    pullup: [28, 22, 18, 14, 10],
  };
  const values = scope === "mine" ? [82, 5430, 126, 28] : stats[event];
  const names =
    scope === "world"
      ? ["Kristof Milak", "David Popovici", "Caeleb Dressel", "Ilya Kharun", "Pan Zhanle"]
      : ["علی رضایی", "مهدی کاظمی", "حسین محمدی", "امیر حسینی", "سجاد نادری"];
  const items = keys.map((key, index) => ({
    event: key,
    rank: index + 1,
    name: names[index],
    iran: scope !== "world",
    region: (scope === "world"
      ? ["مجارستان", "رومانی", "آمریکا", "کانادا", "چین"]
      : ["تهران", "اصفهان", "مشهد", "شیراز", "تبریز"])[index],
    value: scope === "iran" && event === "swim" ? [78, 75, 72, 69, 67][index] : values[index],
    decision: scope === "mine" && index === 3 ? null : true,
    createdAt:
      scope === "world"
        ? ["2024-07-20", "2024-06-12", "2023-07-29", "2022-08-23", "2024-02-28"][index]
        : scope === "iran"
          ? ["2025-08-09", "2025-07-17", "2025-07-06", "2025-06-18", "2025-06-02"][index]
          : new Date(Date.UTC(2025, 7, 30 - index * 3)).toISOString(),
  }));
  return {
    items,
    own: scope === "friends" ? items[1] : scope === "mine" ? { ...items[0], rank: 324 } : null,
  };
}
function amount(row: RecordRow) {
  return row.event === "run"
    ? (row.value / 1000).toLocaleString("fa-IR", { maximumFractionDigits: 3 })
    : faNumber.format(row.value);
}
const unit = (key: EventKey) => (key === "run" ? "کیلومتر" : "تکرار");

export function RecordsView({ ctx }: ViewProps) {
  const params = new URLSearchParams(location.search);
  const key = params.get("scope") as Scope;
  const [scope, setScope] = useState<Scope>(() => (Object.hasOwn(scopes, key) ? key : "mine"));
  const initial = params.get("event") as EventKey;
  const [event, setEvent] = useState<EventKey>(() => (Object.hasOwn(events, initial) ? initial : "swim"));
  const [panel, setPanel] = useState<"board" | "submit" | "review">("board");
  const [live, setLive] = useState(hasAccountSession);
  const [refresh, setRefresh] = useState(0);
  const [response, setResponse] = useState<{ key: string; data?: Results; error?: string }>();
  const [expanded, setExpanded] = useState<number>();
  const [notice, setNotice] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const request = new URLSearchParams({ scope: panel === "review" ? "review" : scope, event }).toString();
  const settled = response?.key === request ? response : undefined;
  const result = live ? (settled?.data ?? zero) : examples(scope, event);
  const info = scopes[scope];
  const [all, setAll] = useState(false);
  const local = scope === "mine",
    friends = scope === "friends",
    world = scope === "world";
  const board = !local && !friends;
  const order: Scope[] = local ? ["mine", "world", "iran", "friends"] : ["mine", "friends", "iran", "world"];
  function switchBoard(next: Scope, movement: EventKey) {
    setExpanded(undefined);
    setAll(false);
    setNotice("");
    setPanel("board");
    setScope(next);
    setEvent(movement);
    history.replaceState(history.state, "", "?view=records&scope=" + next + "&event=" + movement);
  }
  const choose = (movement: EventKey) => switchBoard(scope, movement);
  const rows = local && !all && panel !== "review" ? result.items.slice(0, 4) : result.items;

  useEffect(() => {
    if (!live) return;
    let active = true;
    void accountApi<Results>("/records?" + request).then(
      (data) => {
        if (active) setResponse({ key: request, data });
      },
      (error) => {
        if (!active) return;
        if (!hasAccountSession()) setLive(false);
        else setResponse({ key: request, error: error.message });
      },
    );
    return () => {
      active = false;
    };
  }, [live, request, refresh]);

  async function review(id: string, approved: boolean) {
    if (reviewing) return;
    setReviewing(true);
    setNotice("");
    try {
      await accountApi("/records/" + id + "/review", "PUT", { approved });
      setExpanded(undefined);
      setRefresh((count) => count + 1);
      setNotice(approved ? "رکورد تأیید شد." : "رکورد رد شد.");
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setReviewing(false);
    }
  }

  return (
    <main className="achievement-stage records-stage" data-scope={scope} dir="rtl">
      <AppHeader ctx={ctx} />
      <nav className="record-tabs" dir="ltr" aria-label="جدول‌های رکورد">
        {order.map((name) => (
          <a
            key={name}
            data-tone={name}
            aria-current={scope === name ? "page" : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              switchBoard(name, event);
            }}
            href={"?view=records&scope=" + name + "&event=" + event}
          >
            <Art name={"tab-" + name} />
            <span>{scopes[name].title}</span>
          </a>
        ))}
      </nav>
      <header className="record-banner ach-glass" data-tone={scope} dir="ltr">
        <Art name={"badge-" + scope} />
        <div>
          <h1>{scope === "iran" ? info.title + " ایران" : info.title}</h1>
          <p>{info.detail}</p>
        </div>
        {friends ? (
          <div className="record-friends">
            <Art name="tab-friends" />
          </div>
        ) : (
          <div className="record-rank" dir="rtl">
            <small>
              {local ? "رتبهٔ من" : world ? "رتبه برتر جهان" : "رتبه برتر کشور"} <Icon name="crown" />
            </small>
            <b>
              {local
                ? result.own?.rank
                  ? faNumber.format(result.own.rank)
                  : "—"
                : result.items.length
                  ? "1"
                  : "—"}
              {local && !live && <span className="record-trend">↑ +۸</span>}
              {board && <Art name={world ? "tab-world" : "flag-iran"} />}
            </b>
            {local && (
              <small>
                {live
                  ? result.own
                    ? "جهانی · " + events[result.own.event].label
                    : "در سطح جهانی"
                  : "در سطح جهانی · نمونه"}
              </small>
            )}
          </div>
        )}
        {!local && <Icon name="right" />}
      </header>
      {!local && (
        <>
          {board && <EventPicker event={event} choose={choose} />}
          <EventTabs event={event} choose={choose} board={board} />
          {friends && <EventPicker event={event} choose={choose} friends />}
        </>
      )}
      <div className={board ? "record-board" : "record-results"}>
        {!local && (
          <section className="record-highlight ach-glass" dir="ltr">
            <div className="record-rank-display">
              {friends ? (
                <>
                  {!live ? (
                    <Art name="second" />
                  ) : (
                    <b>{result.own?.rank ? faNumber.format(result.own.rank) : "—"}</b>
                  )}
                  <small>رتبهٔ شما در بین دوستان</small>
                </>
              ) : (
                <Art name="five" />
              )}
            </div>
            <div className="record-highlight-copy">
              {friends && <Art name={event} />}
              <strong>{friends ? events[event].title : world ? "۵ نفر برتر جهان" : "۵ نفر برتر کشور"}</strong>
              {friends ? (
                <>
                  <b>{result.own ? amount(result.own) : "—"}</b>
                  <small>{event === "run" ? "کیلومتر" : "تعداد تکرار"}</small>
                </>
              ) : (
                <small>رکورد {events[event].title}</small>
              )}
            </div>
            <aside>
              {board && (
                <>
                  <Art name={world ? "tab-world" : "flag-iran"} />
                  {world ? "جهان" : "ایران"}
                </>
              )}
              <span className={board ? "neon-frame record-event-mark" : "record-event-mark"}>
                <Art name={event} />
              </span>
              {friends && <Icon name="right" />}
            </aside>
          </section>
        )}
        {board ? (
          <div className="record-columns" data-live={live} dir="ltr">
            <span>رتبه</span>
            {world && <span aria-hidden="true" />}
            <span>نام و نام خانوادگی</span>
            {(!world || live) && <span>{event === "run" ? "کیلومتر" : "تعداد تکرار"}</span>}
            <span>{world ? "کشور" : "استان"}</span>
            <span>تاریخ ثبت رکورد</span>
          </div>
        ) : (
          <div className="record-subhead">
            <h2>
              <Icon name={local ? "trophy" : "people"} />
              {panel === "review" ? "ویدئوهای در انتظار بررسی" : local ? "رکوردهای ثبت شده" : "لیست دوستان"}
            </h2>
            {local && panel !== "review" ? (
              <button
                type="button"
                aria-expanded={all}
                onClick={() => {
                  setExpanded(undefined);
                  setAll(!all);
                }}
              >
                {all ? "نمایش کمتر" : "مشاهده همه"} <Icon name="left" />
              </button>
            ) : (
              <small>
                مرتب‌سازی بر اساس رتبه <b aria-hidden="true">↕</b>
              </small>
            )}
          </div>
        )}
        {all && local && (
          <p className="ach-message" role="status">
            {faNumber.format(result.items.length)} رکورد {live ? "اخیر" : "نمونه"} در فهرست
          </p>
        )}
        {notice && (
          <p className="ach-message" role="status">
            {notice}
          </p>
        )}
        {live && !settled && (
          <p className="ach-message" role="status">
            در حال دریافت رکوردها…
          </p>
        )}
        {settled?.error && (
          <p className="ach-message" role="alert">
            {settled.error}{" "}
            <button type="button" onClick={() => setRefresh((n) => n + 1)}>
              تلاش دوباره
            </button>
          </p>
        )}
        {live && settled?.data && !result.items.length && (
          <p className="ach-message">هنوز رکوردی در این فهرست ثبت نشده است.</p>
        )}
        {result.items.length > 0 && (
          <ol className="record-list" data-live={live}>
            {rows.map((row, index) => (
              <li key={row.id ?? index} data-tier={index} className="ach-glass">
                <button
                  className="record-row"
                  type="button"
                  aria-expanded={expanded === index}
                  onClick={() => setExpanded(expanded === index ? undefined : index)}
                >
                  <span className="record-position">
                    {local ? (
                      <Art
                        name={
                          ["run", "pushup", "squat", "pullup"].includes(row.event)
                            ? "mine-" + row.event
                            : row.event
                        }
                      />
                    ) : (
                      <>
                        {(row.rank ?? 6) < 4 && <Icon name="crown" />}
                        <b>{row.rank ?? index + 1}</b>
                      </>
                    )}
                  </span>
                  {!local && scope !== "iran" && (
                    <span className="record-avatar">
                      {live ? (
                        <Icon name="user" />
                      ) : (
                        <Art name={"avatar-" + (world ? 56 : 54) + "-" + index} />
                      )}
                    </span>
                  )}
                  <span className="record-name">
                    <b dir="auto">
                      {local && panel !== "review" ? events[row.event].label : row.name || "کاربر وینکست"}
                    </b>
                    {!board && <small>{local ? displayDate(row.createdAt) : events[row.event].title}</small>}
                  </span>
                  {(!world || live) && (
                    <span className="record-value">
                      {local && (
                        <small>
                          {panel === "review"
                            ? events[row.event].label
                            : live
                              ? "مقدار رکورد"
                              : "بهترین رکورد"}
                        </small>
                      )}
                      <strong>{amount(row)}</strong> {local && <small>{unit(row.event)}</small>}
                      {friends && <small>{event === "run" ? "کیلومتر" : "تعداد تکرار"}</small>}
                    </span>
                  )}
                  {local && (
                    <span className="record-state" data-state={String(row.decision)}>
                      <Icon name={row.decision === null ? "clock" : row.decision ? "check" : "close"} />
                      {row.decision === null ? "در انتظار تأیید" : row.decision ? "تأیید شده" : "رد شده"}
                    </span>
                  )}
                  {board && (
                    <>
                      <span className="record-region">
                        {row.region || (row.iran ? "ایران" : "—")}
                        {row.iran ? <Art name="flag-iran" /> : !live && <Art name={"flag-" + index} />}
                      </span>
                      <time>
                        {world ? row.createdAt.slice(0, 10).replaceAll("-", "/") : displayDate(row.createdAt)}
                      </time>
                    </>
                  )}
                  <Icon name="right" />
                </button>
                {expanded === index && (
                  <div className="record-detail">
                    <p>
                      {events[row.event].title} · {amount(row)} {unit(row.event)} ·{" "}
                      {displayDate(row.createdAt)}
                      {!live && " · نمونه"}
                    </p>
                    {live && row.id && scope === "mine" && (
                      <video controls playsInline preload="none" src={"/api/media/" + row.id + "/content"} />
                    )}
                    {panel === "review" && row.id && (
                      <div className="record-review-actions">
                        <button type="button" disabled={reviewing} onClick={() => void review(row.id!, true)}>
                          تأیید رکورد
                        </button>
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={() => void review(row.id!, false)}
                        >
                          رد رکورد
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      {scope === "mine" && (
        <section className="record-submit neon-frame">
          <Art name="film" />
          <div>
            <h2>ثبت رکورد جدید</h2>
            <p>ویدئوی رکورد خود را برایمان بفرست تا بررسی و تأیید شود.</p>
          </div>
          <button
            className="ach-action"
            type="button"
            onClick={() => setPanel(panel === "submit" ? "board" : "submit")}
          >
            <Icon name="play" />
            {panel === "submit" ? "بستن فرم" : "ارسال ویدئو"}
          </button>
          {panel === "submit" && (
            <RecordForm
              live={live}
              onSaved={() => {
                setPanel("board");
                setRefresh((n) => n + 1);
                setNotice("رکورد برای بررسی فرستاده شد.");
              }}
            />
          )}
          {result.reviewAllowed && (
            <button
              className="ach-secondary record-review-toggle"
              type="button"
              onClick={() => {
                setExpanded(undefined);
                setPanel(panel === "review" ? "board" : "review");
              }}
            >
              {panel === "review" ? "رکوردهای من" : "بررسی رکوردها"}
            </button>
          )}
        </section>
      )}
      {!local && !live && <small className="ach-sample">اطلاعات نمونه</small>}
      <ActivityLinks ctx={ctx} />
    </main>
  );
}

function EventTabs({
  event,
  choose,
  board,
}: {
  board: boolean;
  event: EventKey;
  choose: (event: EventKey) => void;
}) {
  return (
    <div className="record-events" dir="ltr" role="group" aria-label="حرکت رکورد">
      {(Object.keys(events) as EventKey[]).map((key) => (
        <button key={key} type="button" aria-pressed={key === event} onClick={() => choose(key)}>
          <Art name={key} />
          {board && key === "swim" ? events[key].title : events[key].label}
        </button>
      ))}
    </div>
  );
}
function EventPicker({
  event,
  choose,
  friends,
}: {
  friends?: boolean;
  event: EventKey;
  choose: (event: EventKey) => void;
}) {
  return (
    <label className="record-picker" dir="ltr">
      <Art name={friends ? "tab-friends" : event} />
      <strong>رکورد {events[event].title}</strong>
      <span>
        {!friends && <Icon name="pin" />}
        {friends ? "انتخاب رکورد" : "انتخاب عنوان رکورد"}
        <Icon name="right" />
      </span>
      <select
        aria-label="انتخاب عنوان رکورد"
        value={event}
        onChange={(e) => choose(e.target.value as EventKey)}
      >
        {Object.entries(events).map(([key, info]) => (
          <option key={key} value={key}>
            {info.title}
          </option>
        ))}
      </select>
    </label>
  );
}

function RecordForm({ live, onSaved }: { live: boolean; onSaved: () => void }) {
  const [national, setNational] = useState(false);
  const [event, setEvent] = useState<EventKey>("swim");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const draft = useRef<{
    id: string;
    file: File;
    value: number;
    event: EventKey;
    iran: boolean;
    region: string | undefined;
  } | null>(null);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !live) return;
    const form = new FormData(e.currentTarget);
    const file = (e.currentTarget.elements.namedItem("video") as HTMLInputElement).files?.[0];
    if (!file) return;
    const value = Number(form.get("value")),
      iran = form.has("iran");
    const region = String(form.get("region") || "").trim() || undefined;
    const previous = draft.current;
    const id =
      previous &&
      previous.file === file &&
      previous.value === value &&
      previous.event === event &&
      previous.iran === iran &&
      previous.region === region
        ? previous.id
        : crypto.randomUUID();
    draft.current = { id, file, value, event, iran, region };
    setBusy(true);
    setError("");
    try {
      await uploadEvidence(id, file, "exercise_report");
      await accountApi("/records/" + id, "PUT", { event, value, iran, region });
      onSaved();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="record-form" onSubmit={(e) => void send(e)}>
      <fieldset disabled={busy}>
        <label>
          حرکت
          <select value={event} onChange={(e) => setEvent(e.target.value as EventKey)}>
            {Object.entries(events).map(([key, item]) => (
              <option value={key} key={key}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          مقدار رکورد ({events[event].unit})
          <input name="value" type="number" required min="1" max={event === "run" ? 100000 : 10000} />
        </label>
        <label>
          ویدئوی رکورد
          <input name="video" aria-label="ویدئوی رکورد" type="file" accept="video/*" required />
        </label>
        <label className="ach-check">
          <input
            name="iran"
            type="checkbox"
            checked={national}
            onChange={(e) => setNational(e.target.checked)}
          />{" "}
          شرکت در رتبه‌بندی ایران
        </label>
        <label>
          {national ? "استان" : "کشور"} (اختیاری)
          <input key={String(national)} name="region" maxLength={40} />
        </label>
        <label className="ach-check">
          <input type="checkbox" required /> با نمایش نام و رکورد تأییدشده در جدول رتبه‌بندی موافقم.
        </label>
        {live ? (
          <button className="ach-action" type="submit">
            {busy ? "در حال ارسال…" : "فرستادن برای بررسی"}
          </button>
        ) : (
          <a className="ach-action" href={activitySignIn("records")}>
            برای ارسال ویدئو وارد حساب شو
          </a>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
