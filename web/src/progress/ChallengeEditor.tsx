import { DayStrip } from "./DayStrip";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "../components/Icon";
import { backTo, visit } from "./navigation";
import { HubLink, Panel, SavedFile } from "./ui";
import { useHub } from "./context";
import { blankLesson, categories, challengeIssue, difficulties, fa, mediaKey } from "./model";
import type { Challenge, Exercise, Lesson } from "./model";
import { clearSubmittedDraft, editEntry } from "./storage";
import { sendPublic } from "./publicChallenges";
import { refreshChallenges, savePersonal, supportLabels, type PickedFile } from "./accountChallenges";

function Group({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <fieldset className="ph-group">
      <legend>
        <b>{fa(n)}</b> {title}
      </legend>
      {children}
    </fieldset>
  );
}
function Choices({
  value,
  values,
  change,
}: {
  value: string;
  values: string[];
  change: (v: string) => void;
}) {
  return (
    <div className="ph-choices">
      {values.map((v,i) => (
        <button type="button" key={v} aria-pressed={v === value} onClick={() => change(v)}>
          {values === categories && <Icon name={i===0 ? "sprint" : i===1 ? "growth" : i===2 ? "lotus" : "target"}/>}
          {v}
        </button>
      ))}
    </div>
  );
}
export function ChallengeEditor({ challenge: stored }: { challenge: Challenge }) {
  const { rows, run, notice } = useHub();
  const [personalEdits, setPersonalEdits] = useState<Partial<Challenge>>({});
  const c = { ...stored, ...personalEdits };
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const editVersion = useRef(0);
  const [logo, setLogo] = useState<PickedFile>();
  const [movie, setMovie] = useState<PickedFile>();
  const [send, setSend] = useState(false);
  const [checking, setChecking] = useState(0);
  const [progress,setProgress] = useState("");
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const busy = (value: boolean) => setChecking(n => n + (value ? 1 : -1));
  const pub = c.mode === "public";
  async function patch(up: Partial<Challenge>) {
    setError("");
    if (stored.account || stored.status === "personal") {
      setPersonalEdits((prev) => ({ ...prev, ...up }));
      return;
    }
    const version = ++editVersion.current;
    setSaveState("saving");
    const saved = await run(() =>
      editEntry<Challenge>(c.key, (old) => ({ ...(old ?? c), ...up, status: "draft" }))
    );
    if (version === editVersion.current) setSaveState(saved ? "saved" : "idle");
  }
  async function finish() {
    if (submitting.current || checking) return;
    if (c.submission) {
      submitting.current = true;
      setSaveState("saving");
      setError("");
      setProgress("در حال بررسی اطلاعات چالش…");
      try {
        await sendPublic(c,rows,setProgress);
        const cleared = await clearSubmittedDraft(c.key).then(()=>true,()=>false);
        if (mounted.current) {
          visit({tab:"challenges"},true);
          notice(cleared ? "چالش برای بررسی مدیر ارسال شد." : "چالش ارسال شد. پاک‌کردن پیش‌نویس از دستگاه ممکن نشد.");
        }
        refreshChallenges();
      } catch (e) {
        setError(e instanceof Error && /[آ-ی]/.test(e.message) ? e.message : "ارسال کامل نشد. پیش‌نویس شما محفوظ است.");
      } finally {
        submitting.current = false;
        setProgress("");
        setSaveState("idle");
      }
      return;
    }
    if (c.account) {
      const problem = challengeIssue(c, false, false);
      if (problem) { setError(problem); return; }
      submitting.current = true;
      setSaveState("saving");
      setError("");
      try {
        const saved = await savePersonal(c, logo, movie, send);
        if (mounted.current) {
          visit({ screen:"day", item:saved.key }, true);
          notice(send ? "چالش ذخیره و برای پشتیبانی ارسال شد." : "چالش در حساب شما ذخیره شد.");
        }
        refreshChallenges();
      } catch (e) {
        setError(e instanceof Error && /[آ-ی]/.test(e.message) ? e.message : "ذخیرهٔ چالش ممکن نشد. دوباره تلاش کنید.");
      } finally {
        submitting.current = false;
        setSaveState("idle");
      }
      return;
    }
    const hasIntro = rows.some((e) => e.key === mediaKey(c.key, "intro"));
    let issue = "";
    const saved = await run(() =>
      editEntry<Challenge>(c.key, (old) => {
        const latest = { ...(old ?? c), ...personalEdits };
        issue = challengeIssue(
          latest,
          hasIntro,
          rows.some((e) => e.key === mediaKey(c.key, "lesson-1")),
          rows.some((e) => e.key === mediaKey(c.key, "logo"))
        );
        return issue ? old ?? stored : { ...latest, status: pub ? "prepared" : "personal" };
      })
    );
    if (issue) {
      setError(issue);
      return;
    }
    if (saved) visit({ screen: pub ? "coach" : "day", item: c.key }, true);
  }
  return (
    <Panel title={pub ? "ایجاد چالش عمومی" : "چالش خصوصی"} variant={pub ? "public" : undefined} wide fallback={{ screen: "create" }}>
      <form
        className={pub ? "ph-form ph-public-form" : "ph-form"}
        inert={!!(progress || c.account && saveState === "saving")}
        onSubmit={(e) => {
          e.preventDefault();
          void finish();
        }}
      >
        <Group n={1} title={pub ? "ویدئوی معرفی چالش" : "هدف چالش"}>
          <label>
            {pub ? <span className="sr-only">عنوان چالش</span> : "هدف من"}
            <input
              name="challenge-title"
              key={c.key}
              defaultValue={c.title}
              placeholder={pub ? "عنوان چالش" : "عنوان یا هدف چالش خود را بنویسید"}
              required
              maxLength={100}
              onChange={(e) => void patch({ title: e.target.value })}
            />
          </label>
          {pub && (
            <>
            <SavedFile
              id={mediaKey(c.key, "intro")}
              remoteId={c.submission?.files.intro}
              onBusy={busy}
              label="انتخاب ویدئوی معرفی (حداکثر ۲ دقیقه)"
              accept="video"
              limits={120}
            />
            <div className="ph-public-categories">
              <strong>دسته‌بندی چالش</strong>
              <Choices value={c.category} values={categories} change={(category) => void patch({ category })}/>
            </div>
            </>
          )}
        </Group>
        {pub ? (
          <Group n={2} title="لوگوی چالش">
            <div className="ph-grid2 ph-logo-options">
            <button className="ph-secondary"
              type="button"
              aria-pressed={c.logoRequested}
              onClick={() => void patch({ logoRequested: !c.logoRequested })}
            >
              <Icon name="picture" />
              {c.logoRequested ? "درخواست طراحی لوگو ✓" : "درخواست لوگو"}
            </button>
            <SavedFile id={mediaKey(c.key,"logo")} accept="image" label="انتخاب لوگو"
              onBusy={busy} remoteId={c.submission?.files.logo}
              onSaved={async()=>{ if (c.logoRequested) await patch({logoRequested:false}); }}/>
            </div>
            {c.logoRequested && <small>طراحی با مدیر است. فایل قبلی ارسال نمی‌شود.</small>}
          </Group>
        ) : (
          <Group n={2} title="ویدئوی یادگاری (اختیاری)">
            <div className="ph-grid2">
              <SavedFile
                id={mediaKey(c.key, "memory")}
                accept="video"
                limits={180}
                label={c.account ? "انتخاب فیلم یادگاری (حداکثر ۳ دقیقه)" : "ویدئوی خود را آپلود کنید"}
                accountFile={c.account && {
                  savedId:c.account.souvenirId, selected:movie?.file, busy,
                  choose: file => { setMovie({id:crypto.randomUUID(),file}); setSend(false); },
                }}
              />
              <SavedFile id={mediaKey(c.key, "logo")} accept="image" label="لوگوی چالش (اختیاری)"
                accountFile={c.account && {
                  savedId:c.account.logoId, selected:logo?.file, busy,
                  choose: file => { setLogo({id:crypto.randomUUID(),file}); setSend(false); },
                }} />
            </div>
          </Group>
        )}
        {!pub && (
          <Group n={3} title="قوانین چالش">
            <label>
              <span id="ph-rules-label">قوانین و شرایط</span>
              <textarea
                name="rules"
                aria-labelledby="ph-rules-label"
                defaultValue={c.rules}
                required
                maxLength={3000}
                onChange={(e) => void patch({ rules: e.target.value })}
              />
            </label>
          </Group>
        )}
        {!pub && <Group n={4} title="دسته‌بندی چالش">
          <Choices value={c.category} values={categories} change={(category) => void patch({ category })} />
        </Group>}
        {pub ? (
          <Group n={3} title="زمان شروع چالش به وقت تهران">
            <div className="ph-grid2">
              <label>
                تاریخ شروع
                <input
                  type="date"
                  defaultValue={c.start}
                  required
                  onChange={(e) => void patch({ start: e.target.value })}
                />
              </label>
              <label>
                ساعت شروع
                <input
                  type="time"
                  defaultValue={c.hour}
                  required
                  onChange={(e) => void patch({ hour: e.target.value })}
                />
              </label>
            </div>
          </Group>
        ) : (
          <Group n={5} title="سطح چالش">
            <Choices value={c.level} values={difficulties} change={(level) => void patch({ level })} />
          </Group>
        )}
        <Group n={pub ? 4 : 6} title={pub ? "تعیین مدت زمان چالش" : "عمر چالش (مدت زمان)"}>
          <label>
            تعداد روز
            <input
              key={c.key + "days"}
              name="days"
              type="number"
              min="1"
              max={c.submission ? (c.retention===365 ? 366 : 93) : c.account ? 2147483647 : Number.MAX_SAFE_INTEGER}
              required
              defaultValue={c.days}
              onChange={(e) => {
                const n = e.target.valueAsNumber;
                if (Number.isSafeInteger(n) && n >= 1) void patch({ days: n });
              }}
            />
          </label>
          {pub && (
            <Choices
              value={c.retention === 90 ? "ماندگاری ۳ ماهه" : "ماندگاری ۱ ساله"}
              values={["ماندگاری ۳ ماهه", "ماندگاری ۱ ساله"]}
              change={(v) => void patch({ retention: v.includes("۳") ? 90 : 365 })}
            />
          )}
        </Group>
        {pub && (
          <Group n={6} title="آپلود ویدئوهای چالش">
            <DayStrip days={c.days} lessons={c.lessons} />
          </Group>
        )}
        <p className="ph-note">
          {pub ? (
            <>
              انتشار عمومی به <HubLink to={{ screen: "membership" }}>اشتراک ویژه</HubLink> و تأیید مدیر نیاز
              دارد. ماندگاری یک‌ساله برای اشتراک پرو+ است.
            </>
          ) : c.account ? (
            "چالش در حساب شما ذخیره می‌شود. برای ارسال به پشتیبانی، فیلم یادگاری و لوگو را انتخاب و ارسال را تأیید کنید."
          ) : (
            "هدف و تمرین‌های این چالش روی همین دستگاه ذخیره می‌شوند."
          )}
        </p>
        {c.account && (movie || c.account.souvenirId) && (logo || c.account.logoId) && (
          <div className="ph-checks">
            <label>
              <input type="checkbox" checked={send} onChange={event => setSend(event.target.checked)} />
              مشخصات چالش، لوگو و فیلم یادگاری را برای بررسی به پشتیبانی بفرست.
            </label>
            {c.account.status !== "private" && <small>وضعیت فعلی · {supportLabels[c.account.status]}
              {c.account.status === "submitted" && " • ذخیره بدون تیک، دسترسی پشتیبانی را لغو می‌کند."}</small>}
          </div>
        )}
        {error && (
          <p role="alert" className="ph-error">
            {error}
          </p>
        )}
        {!c.account && !progress && saveState !== "idle" && (
          <small className="ph-note" role="status">
            {saveState === "saving" ? "در حال ذخیرهٔ پیش‌نویس…" : "پیش‌نویس روی این دستگاه ذخیره شد."}
          </small>
        )}
        <button className="ph-primary" type="submit" disabled={saveState === "saving" || checking > 0}>
          <Icon name="check" />
          {c.submission ? "ارسال برای بررسی مدیر" : pub ? "آماده‌سازی برای ارسال به پشتیبانی" : send ? "تأیید و ارسال به پشتیبانی" :
            c.account?.revision ? "ذخیرهٔ تغییرات" : "تأیید و ساخت چالش شخصی"}
        </button>
      </form>
      {progress && <p role="status">{progress}</p>}
      {c.account && saveState === "saving" && <p role="status">در حال ذخیرهٔ چالش و فایل‌ها…</p>}
    </Panel>
  );
}
export function SessionEditor({ challenge: c }: { challenge: Challenge }) {
  const { route, run } = useHub();
  const [checking,setChecking] = useState(false);
  const day = Math.min(route.day, c.days),
    lesson = c.lessons[day] ?? blankLesson();
  const [name, setName] = useState(""),
    [format, setFormat] = useState<"photo" | "video">("photo"),
    [count, setCount] = useState(1);
  function mutate(change: (value: Lesson) => Lesson) {
    return run(() =>
      editEntry<Challenge>(c.key, (old) => {
        const current = old ?? c;
        return {
          ...current,
          status: "draft",
          lessons: { ...current.lessons, [day]: change(current.lessons[day] ?? blankLesson()) },
        };
      })
    );
  }
  async function add() {
    if (!name.trim() || lesson.exercises.length>=7) return;
    const exercise: Exercise = { id: crypto.randomUUID(), title: name.trim(), format, count };
    if (await mutate((l) => ({ ...l, exercises: [...l.exercises, exercise] }))) setName("");
  }
  return (
    <Panel title={"اطلاعات جلسه · روز " + fa(day)} variant="session" fallback={{ screen: "public", item: c.key }}>
      <div className="ph-form">
        <SavedFile
          id={mediaKey(c.key, "lesson-" + day)}
          remoteId={c.submission?.files["lesson-" + day]}
          onBusy={setChecking}
          accept="video"
          limits={900}
          label="انتخاب ویدئوی جلسه (حداکثر ۱۵ دقیقه)"
        />
        <label>
          نام جلسه
          <input
            defaultValue={lesson.title}
            maxLength={120}
            onChange={(e) => {
              const title = e.target.value;
              void mutate((l) => ({ ...l, title }));
            }}
          />
        </label>
        <ul className="ph-list">
          {lesson.exercises.map((x) => (
            <li key={x.id}>
              {x.title} · {fa(x.count)} {x.format === "photo" ? "عکس" : "ویدئو"}{" "}
              <button
                type="button"
                aria-label={"حذف " + x.title}
                onClick={() =>
                  void mutate((l) => ({ ...l, exercises: l.exercises.filter((y) => y.id !== x.id) }))
                }
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <label>
            نام تمرین
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
          </label>
          <strong>نحوهٔ ارسال تمرینات</strong>
          <Choices
            value={format === "photo" ? "عکس" : "ویدئو"}
            values={["عکس", "ویدئو"]}
            change={(v) => setFormat(v === "عکس" ? "photo" : "video")}
          />
          <label>
            تعداد تمرین
            <select aria-label="تعداد تمرین" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {fa(n)}
                </option>
              ))}
            </select>
          </label>
          <button className="ph-secondary" type="submit" disabled={lesson.exercises.length>=7}>
            <Icon name="plus" />
            افزودن تمرین
          </button>
        </form>
        <button
          className="ph-primary"
          type="button"
          disabled={checking || !lesson.title.trim()}
          onClick={() => backTo({ screen: "public", item: c.key })}
        >
          <Icon name="check" />
          تأیید و ادامه
        </button>
      </div>
    </Panel>
  );
}
