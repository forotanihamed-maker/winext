import { useEffect, useRef, useState } from "react";
import { hasAccountSession, accountApi } from "../account/api";
import { AppHeader } from "../components/AppHeader";
import { Icon } from "../components/Icon";
import { href } from "../lib/preview";
import { useDiscActivity } from "../personal/useDiscActivity";
import { useProgressData } from "../progress/storage";
import { mediaKey, today } from "../progress/model";
import { useLocalFile } from "../progress/useLocalFile";
import type { ViewProps } from "../types";
import { Art, AchievementBack } from "./ActivityLinks";
import { activitySignIn, activityUuid, uploadEvidence } from "./api";
import "./achievements.css";

type Activity = "sport" | "mind";
type Pair = {
  id: string;
  activity: Activity;
  host: string | null;
  guest: string | null;
  paired: boolean;
  isHost: boolean;
  expired: boolean;
  photoId: string | null;
};
const tiles = [
  ["routine", "نظم شخصی", "routines"],
  ["calm", "آرامش درونی", "calm"],
  ["runner", "ورزش", "run"],
  ["mind", "رشد ذهنی", "mind"],
] as const;
const steps = [
  ["brain", "اول یکی از گزینه‌های رشد ذهنی یا ورزش را انجام بده."],
  ["link", "بعد از انجام آن، لینک دعوت را بفرست."],
  ["camera", "و یک عکس یادگاری بگیرید."],
  ["cup", "هر دو نفر امتیاز می‌گیرید."],
];
const invitation = (id: string) => "?view=companions&invite=" + id;

function ChallengeLogo() {
  const { rows } = useProgressData();
  const day = Date.parse(today());
  const active = rows.flatMap((r) => {
    if (r.type !== "participation" && !(r.type === "challenge" && r.status === "personal")) return [];
    const elapsed = day - Date.parse(r.start);
    return elapsed >= 0 && elapsed < r.days * 86400000
      ? [{ item: r.type === "participation" ? r.item : r.key, title: r.title }]
      : [];
  })[0];
  const { url } = useLocalFile(mediaKey(active?.item ?? "default", "logo"));
  return (
    <div className="companion-logo">
      {url && active ? (
        <img src={url} alt={active.title} />
      ) : active ? (
        <strong>{active.title}</strong>
      ) : (
        <span className="wordmark" lang="en" dir="ltr">
          WIN<span>EXT</span>
        </span>
      )}
    </div>
  );
}

export function CompanionsView({ ctx }: ViewProps) {
  const rawId = new URLSearchParams(location.search).get("invite");
  const id = rawId && activityUuid.test(rawId) ? rawId : undefined;
  const [pair, setPair] = useState<Pair>();
  const [activity, setActivity] = useState<Activity>();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState("");
  const [link, setLink] = useState("");
  const [retry, setRetry] = useState(0);
  const [live, setLive] = useState(hasAccountSession);
  const completed = useDiscActivity(null, true);
  const draft = useRef<{ id: string; activity: Activity } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const photo = pair?.photoId ? "/api/media/" + pair.photoId + "/content" : preview;
  const selected = activity ?? (completed.C ? "mind" : completed.I ? "sport" : undefined);
  const needsAccept = pair && !pair.isHost && !pair.paired;
  const invalid = !!rawId && !id;
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  useEffect(() => {
    if (!live || invalid || pair?.paired || pair?.expired) return;
    let active = true;
    let timer: number;
    async function read() {
      try {
        const updated = await accountApi<Pair | null>(id ? "/companions/" + id : "/companions");
        if (!active || !updated) return;
        setPair(updated);
        if (updated.isHost && !updated.paired && !updated.expired) timer = window.setTimeout(read, 8000);
      } catch (error) {
        if (active) {
          setNotice((error as Error).message);
          if (!hasAccountSession()) setLive(false);
        }
      }
    }
    void read();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [id, invalid, live, pair?.paired, pair?.expired, retry]);

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (error) {
      setNotice((error as Error).message);
      if (!hasAccountSession()) setLive(false);
    } finally {
      setBusy(false);
    }
  }
  async function share(session: Pair) {
    const url = new URL(invitation(session.id), location.href).href;
    setLink(url);
    if (navigator.share) {
      try {
        await navigator.share({ title: "همنورد من", url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice("لینک دعوت کپی شد.");
    } catch {
      setNotice("لینک زیر را برای همنوردت بفرست.");
    }
  }
  async function invite() {
    if (!selected) return;
    if (draft.current?.activity !== selected || pair?.id === draft.current.id)
      draft.current = { id: crypto.randomUUID(), activity: selected };
    const created = await accountApi<Pair>("/companions/" + draft.current.id, "PUT", { activity: selected });
    history.replaceState(history.state, "", invitation(created.id));
    setPair(created);
    setOpen(false);
    setLink("");
    await share(created);
  }
  async function save(file: File) {
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      !file.size ||
      file.size > 12 * 1024 * 1024
    )
      throw new Error("عکس JPG، PNG یا WebP تا ۱۲ مگابایت انتخاب کن.");
    if (!live) {
      setPreview(URL.createObjectURL(file));
      setNotice("این پیش‌نمایش موقت است و با بستن صفحه پاک می‌شود.");
      return;
    }
    if (!pair?.paired) throw new Error("اول همنوردت باید دعوت را بپذیرد.");
    const mediaId = crypto.randomUUID();
    await uploadEvidence(mediaId, file, "performance_photo");
    setPair(await accountApi<Pair>("/companions/" + pair.id + "/photo", "PUT", { mediaId }));
    setNotice("عکس یادگاری در حساب خودت ذخیره شد.");
  }
  return (
    <main className="achievement-stage companions-stage" dir="rtl">
      <AppHeader ctx={ctx} />
      <nav className="companion-tiles" dir="ltr" aria-label="فعالیت‌ها">
        {tiles.map(([art, title, view]) => (
          <a key={view} className="ach-glass" {...ctx.link(href(view))}>
            <Art name={art} />
            <span dir="rtl">{title}</span>
            <Icon name="right" />
          </a>
        ))}
      </nav>
      <section className="companion-panel neon-frame">
        <header className="neon-frame" dir="ltr">
          <button type="button" aria-label="بازگشت به نظم شخصی" onClick={() => ctx.back("activities")}>
            <Icon name="left" />
          </button>
          <Art name="partner" />
          <h1>همنورد من</h1>
          <span>رشد دو نفره</span>
        </header>
        <div className="companion-guide neon-frame">
          <ol dir="ltr">
            {steps.map(([icon, description], i) => (
              <li key={icon}>
                <b>{i + 1}</b>
                {icon === "link" ? (
                  <span className="companion-step-link">
                    <Icon name="link" />
                  </span>
                ) : (
                  <Art name={icon} />
                )}
                <span dir="rtl">{description}</span>
                {i < 3 && <Icon name="right" />}
              </li>
            ))}
          </ol>
          <div className="companion-actions neon-frame" dir="ltr">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (pair?.paired) {
                  setOpen((v) => !v);
                  return;
                }
                if (pair?.isHost && !pair.expired) void perform(() => share(pair));
                else setOpen((v) => !v);
              }}
            >
              <span className="companion-send" aria-hidden="true">
                <Icon name="left" />
                <Icon name="phone" />
                <Icon name="right" />
              </span>
              <span dir="rtl">
                {pair?.paired
                  ? "دعوت جدید"
                  : needsAccept || (id && !live)
                    ? "مشاهدهٔ دعوت"
                    : pair?.isHost && !pair.expired
                      ? "ارسال لینک دعوت"
                      : "دعوت از همنورد"}
              </span>
            </button>
            {photo ? <img className="companion-photo" src={photo} alt="عکس یادگاری من" /> : <ChallengeLogo />}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                live && !pair?.paired
                  ? setNotice("اول دعوت را با همنوردت تکمیل کن.")
                  : fileInput.current?.click()
              }
            >
              <Art name="photo" />
              <span dir="rtl">{photo ? "تغییر عکس" : "عکس یادگاری بگیرید"}</span>
            </button>
            <input
              hidden
              ref={fileInput}
              aria-label="عکس یادگاری"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="user"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void perform(() => save(file));
              }}
            />
          </div>
          {invalid && (
            <p className="ach-message" role="alert">
              لینک دعوت معتبر نیست.
            </p>
          )}
          {!live && (open || id) && (
            <p className="ach-message">
              برای ثبت همراهی، هر دو نفر باید وارد حساب شوند.{" "}
              <a href={activitySignIn("companions", id)}>ورود به حساب</a>
            </p>
          )}
          {live && id && !pair && !notice && (
            <p className="ach-message" role="status">
              در حال دریافت دعوت…
            </p>
          )}
          {live && (open || (pair?.expired && !pair.paired)) && (!id || pair?.paired || pair?.expired) && (
            <div className="companion-invite">
              <p>کدام فعالیت امروز را انجام دادید؟</p>
              <button type="button" aria-pressed={selected === "mind"} onClick={() => setActivity("mind")}>
                رشد ذهنی
              </button>
              <button type="button" aria-pressed={selected === "sport"} onClick={() => setActivity("sport")}>
                ورزش
              </button>
              <button
                type="button"
                className="ach-action"
                disabled={!selected || busy}
                onClick={() => void perform(invite)}
              >
                ساخت لینک دعوت
              </button>
            </div>
          )}
          {pair && (
            <div className="ach-message" role="status">
              {pair.activity === "mind" ? "رشد ذهنی" : "ورزش"} ·{" "}
              {pair.paired
                ? "همنورد شما " + ((pair.isHost ? pair.guest : pair.host) || "کاربر وینکست")
                : pair.expired
                  ? "مهلت این دعوت تمام شده است."
                  : pair.isHost
                    ? "در انتظار پذیرش همنورد تا ۲۴ ساعت"
                    : (pair.host || "یک کاربر") + " تو را دعوت کرده است."}
              {needsAccept && (
                <button
                  className="ach-action"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () =>
                      setPair(await accountApi<Pair>("/companions/" + pair.id + "/accept", "PUT")),
                    )
                  }
                >
                  پذیرش دعوت
                </button>
              )}
              {link && !pair.paired && !pair.expired && (
                <input
                  dir="ltr"
                  aria-label="لینک دعوت"
                  readOnly
                  value={link}
                  onFocus={(e) => e.target.select()}
                />
              )}
            </div>
          )}
          {notice && (
            <p className="ach-message" role="status">
              {notice}{" "}
              {live && !pair && (
                <button
                  type="button"
                  onClick={() => {
                    setNotice("");
                    setRetry((n) => n + 1);
                  }}
                >
                  تلاش دوباره
                </button>
              )}
            </p>
          )}
          <div className="companion-reward neon-frame" dir="ltr">
            <Art name="gift" />
            <b>+۲۰</b>
            <span>امتیاز مشترک</span>
          </div>
          {pair?.paired && (
            <small className="ach-message">همراهی ثبت شد. امتیازی به حساب اضافه نشده است.</small>
          )}
        </div>
      </section>
      <AchievementBack ctx={ctx} />
    </main>
  );
}
