import { DayStrip } from "./DayStrip";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "../components/Icon";
import { backTo, visit } from "./navigation";
import { HubLink, Panel, SavedFile } from "./ui";
import { useHub } from "./context";
import { blankLesson, categories, challengeIssue, difficulties, fa, mediaKey } from "./model";
import type { Challenge, Exercise, Lesson } from "./model";
import { editEntry } from "./storage";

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
      {values.map((v) => (
        <button type="button" key={v} aria-pressed={v === value} onClick={() => change(v)}>
          {v}
        </button>
      ))}
    </div>
  );
}
export function ChallengeEditor({ challenge: stored }: { challenge: Challenge }) {
  const { rows, run } = useHub();
  const [personalEdits, setPersonalEdits] = useState<Partial<Challenge>>({});
  const c = { ...stored, ...personalEdits };
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const editVersion = useRef(0);
  const pub = c.mode === "public";
  async function patch(up: Partial<Challenge>) {
    setError("");
    if (stored.status === "personal") {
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
    const hasIntro = rows.some((e) => e.key === mediaKey(c.key, "intro"));
    let issue = "";
    const saved = await run(() =>
      editEntry<Challenge>(c.key, (old) => {
        const latest = { ...(old ?? c), ...personalEdits };
        issue = challengeIssue(
          latest,
          hasIntro,
          rows.some((e) => e.key === mediaKey(c.key, "lesson-1"))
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
    <Panel title={pub ? "ایجاد چالش عمومی" : "چالش خصوصی"} wide fallback={{ screen: "create" }}>
      <form
        className="ph-form"
        onSubmit={(e) => {
          e.preventDefault();
          void finish();
        }}
      >
        <Group n={1} title={pub ? "ویدئوی معرفی چالش" : "هدف چالش"}>
          <label>
            {pub ? "عنوان چالش" : "هدف من"}
            <input
              name="challenge-title"
              key={c.key}
              defaultValue={c.title}
              placeholder="عنوان یا هدف چالش خود را بنویسید"
              required
              maxLength={100}
              onChange={(e) => void patch({ title: e.target.value })}
            />
          </label>
          {pub && (
            <SavedFile
              id={mediaKey(c.key, "intro")}
              label="انتخاب ویدئوی معرفی (حداکثر ۲ دقیقه)"
              accept="video"
              limits={120}
            />
          )}
        </Group>
        {pub ? (
          <Group n={2} title="لوگوی چالش">
            <button
              type="button"
              aria-pressed={c.logoRequested}
              onClick={() => void patch({ logoRequested: !c.logoRequested })}
            >
              <Icon name="picture" />
              {c.logoRequested ? "درخواست طراحی لوگو در پیش‌نویس ثبت شد" : "درخواست لوگو"}
            </button>
          </Group>
        ) : (
          <Group n={2} title="ویدئوی یادگاری (اختیاری)">
            <div className="ph-grid2">
              <SavedFile
                id={mediaKey(c.key, "memory")}
                accept="video"
                limits={180}
                label="ویدئوی خود را آپلود کنید"
              />
              <SavedFile id={mediaKey(c.key, "logo")} accept="image" label="لوگوی چالش (اختیاری)" />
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
        <Group n={pub ? 3 : 4} title="دسته‌بندی چالش">
          <Choices value={c.category} values={categories} change={(category) => void patch({ category })} />
        </Group>
        {pub ? (
          <Group n={4} title="زمان شروع چالش">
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
        <Group n={pub ? 5 : 6} title="عمر چالش (مدت زمان)">
          <label>
            تعداد روز
            <input
              key={c.key + "days"}
              name="days"
              type="number"
              min="1"
              max={Number.MAX_SAFE_INTEGER}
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
              دارد. ماندگاری یک‌ساله برای اشتراک پلاس است.
            </>
          ) : (
            "هدف و تمرین‌های این چالش روی همین دستگاه ذخیره می‌شوند."
          )}
        </p>
        {error && (
          <p role="alert" className="ph-error">
            {error}
          </p>
        )}
        {saveState !== "idle" && (
          <small className="ph-note" role="status">
            {saveState === "saving" ? "در حال ذخیرهٔ پیش‌نویس…" : "پیش‌نویس روی این دستگاه ذخیره شد."}
          </small>
        )}
        <button className="ph-primary" type="submit" disabled={saveState === "saving"}>
          <Icon name="check" />
          {pub ? "آماده‌سازی برای ارسال به پشتیبانی" : "تأیید و ساخت چالش شخصی"}
        </button>
      </form>
    </Panel>
  );
}
export function SessionEditor({ challenge: c }: { challenge: Challenge }) {
  const { route, run } = useHub();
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
    if (!name.trim()) return;
    const exercise: Exercise = { id: crypto.randomUUID(), title: name.trim(), format, count };
    if (await mutate((l) => ({ ...l, exercises: [...l.exercises, exercise] }))) setName("");
  }
  return (
    <Panel title={"اطلاعات جلسه · روز " + fa(day)} fallback={{ screen: "public", item: c.key }}>
      <div className="ph-form">
        <SavedFile
          id={mediaKey(c.key, "lesson-" + day)}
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
          <button className="ph-secondary" type="submit">
            <Icon name="plus" />
            افزودن تمرین
          </button>
        </form>
        <button
          className="ph-primary"
          type="button"
          disabled={!lesson.title.trim()}
          onClick={() => backTo({ screen: "public", item: c.key })}
        >
          <Icon name="check" />
          تأیید و ادامه
        </button>
      </div>
    </Panel>
  );
}
