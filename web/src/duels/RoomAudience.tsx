import { useEffect, useRef, useState } from "react";
import { accountApi } from "../account/api";
import { Icon } from "../components/Icon";
import { duelMoves, type DuelMove } from "./links";
import { RoundClock } from "./RoundClock";
import arena from "../../../mobile/assets/duels/arena.webp";

type Seat = "host" | "guest";
type Result = { exercise: DuelMove; at: string; result: "win" | "loss" | "draw" };
export type Audience = {
  exercise: DuelMove;
  roundCount: number;
  roundSeconds: number;
  scheduledAt: string | null;
  finished: boolean;
  hostName: string | null;
  guestName: string | null;
  seat: Seat | null;
  history: Record<Seat, Result[]>;
  prediction: Seat | "close" | null;
  comments: { id: string; text: string; name: string | null; at: string }[];
};
const tabs = ["دوئل فعال", "سوابق دوئل", "نظرات"] as const;
export function RoomAudience({ id, initial }: { id: string; initial: Audience }) {
  const [data, setData] = useState(initial),
    [tab, setTab] = useState(0),
    [opinion, setOpinion] = useState(""),
    [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const generation = useRef(0),
    locked = useRef(false),
    pending = useRef({ id: "", text: "" });
  const path = "/duels/" + id + "/audience";
  useEffect(() => {
    let active = true;
    const timer = setInterval(async () => {
      if (document.hidden || locked.current) return;
      const current = ++generation.current;
      try {
        const next = await accountApi<Audience>(path);
        if (active && generation.current === current) {
          setData(next);
          setError("");
        }
      } catch (e) {
        if (active && generation.current === current)
          setError(e instanceof Error ? e.message : "دریافت تغییرات ممکن نشد.");
      }
    }, 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path]);
  async function save(suffix: string, body: object) {
    if (locked.current) return;
    locked.current = true;
    generation.current++;
    setBusy(true);
    setError("");
    try {
      await accountApi(path + suffix, "PUT", body);
      setData(await accountApi<Audience>(path));
      if (suffix.startsWith("/comments")) {
        setOpinion("");
        setWriting(false);
        pending.current = { id: "", text: "" };
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "ذخیره ممکن نشد.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const names = { host: data.hostName || "سازندهٔ دوئل", guest: data.guestName || "حریف" };
  return (
    <section className="duel-form live-audience" dir="rtl">
      <h1>{tab === 0 ? "دوئل فعال" : "سوابق دوئل"}</h1>
      <nav aria-label="جزئیات رقابت">
        {tabs.map((name, i) => (
          <button
            type="button"
            key={name}
            aria-current={tab === i ? "page" : undefined}
            onClick={() => setTab(i)}
          >
            {name}
          </button>
        ))}
      </nav>
      <div
        className="live-versus"
        style={{ backgroundImage: "linear-gradient(0deg,#0208199c,#01081799),url(" + arena + ")" }}
      >
        <strong>{names.host}</strong>
        <b lang="en">VS</b>
        <strong>{names.guest}</strong>
      </div>
      {tab === 0 && (
        <>
          <h2>{duelMoves[data.exercise]}</h2>
          <p>
            {data.roundCount.toLocaleString("fa-IR")} راند · هر راند {data.roundSeconds.toLocaleString("fa-IR")}{" "}
            ثانیه
          </p>
          {data.scheduledAt && <time>{new Date(data.scheduledAt).toLocaleString("fa-IR")}</time>}
          {data.finished ? (
            <p>دوئل پایان یافته است.</p>
          ) : data.seat ? (
            <RoundClock id={id} seat={data.seat} />
          ) : (
            <p>هر دو ورزشکار این دوئل را پذیرفته‌اند.</p>
          )}
        </>
      )}
      {tab === 1 && (
        <div className="live-history">
          {(["host", "guest"] as const).map((seat) => (
            <section key={seat}>
              <h2>{names[seat]}</h2>
              {data.history[seat].length ? (
                <ul>
                  {data.history[seat].map((r, i) => (
                    <li key={i}>
                      {duelMoves[r.exercise]} · {{ win: "برد", loss: "باخت", draw: "مساوی" }[r.result]}{" "}
                      <time>{new Date(r.at).toLocaleDateString("fa-IR")}</time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>سابقه‌ای برای نمایش وجود ندارد.</p>
              )}
            </section>
          ))}
        </div>
      )}
      {tab === 2 && (
        <>
          <section>
            <h2>پیش‌بینی برنده</h2>
            <div className="duel-options">
              {(["host", "close", "guest"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={busy || data.finished}
                  aria-pressed={p === data.prediction}
                  onClick={() => void save("/prediction", { choice: p })}
                >
                  {p === "close" ? "نزدیک به هم" : names[p]}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2>نظرات</h2>
            {data.comments.length ? (
              <ul>
                {data.comments.map((c) => (
                  <li key={c.id}>
                    <b>{c.name || "ورزشکار"}</b> · {c.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p>اولین نظر این رقابت را بنویسید.</p>
            )}
            {writing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const text = opinion.trim();
                  if (!text) return;
                  if (pending.current.text !== text) pending.current = { id: crypto.randomUUID(), text };
                  void save("/comments/" + pending.current.id, { text });
                }}
              >
                <label>
                  متن نظر
                  <textarea
                    autoFocus
                    required
                    maxLength={500}
                    value={opinion}
                    onChange={(e) => setOpinion(e.target.value)}
                  />
                </label>
                <button disabled={busy || !opinion.trim()}>ارسال نظر</button>
              </form>
            ) : (
              <button onClick={() => setWriting(true)}>
                <Icon name="send" /> نوشتن نظر
              </button>
            )}
          </section>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
