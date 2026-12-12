import { useState } from "react";
import { Icon } from "../components/Icon";
import { duelMoves, duelOptions, getMove, type DuelMove } from "../duels/links";
import arena from "../../../mobile/assets/duels/arena.webp";
import pushIcon from "../../../mobile/assets/duels/push_up.webp";
import plankIcon from "../../../mobile/assets/duels/plank.webp";
import squatIcon from "../../../mobile/assets/duels/squat.webp";
import athleteA from "../assets/profile/public-portrait.webp";
import athleteB from "../assets/profile/sample-portrait.webp";
import { liveDuelUrl, visit } from "./navigation";
import { fa, type Choice, type Opinion } from "./model";
import { editEntry } from "./storage";
import { getCard } from "./catalog";
import { HubLink, Panel } from "./ui";
import { useHub } from "./context";

const moveArt = { push_up: pushIcon, plank: plankIcon, squat: squatIcon };
const guide = {
  push_up: "گوشی را روبه‌رو، نزدیک زمین بگذارید و در شروع ست کمی در وضعیت بالا بمانید.",
  plank: "گوشی را از پهلو قرار دهید تا شانه، لگن و مچ پا در کادر باشند. طولانی‌ترین زمان پیوسته ثبت می‌شود.",
  squat:
    "از پهلو بایستید. شانه، لگن، زانو و مچ پا باید در کادر باشند. با بازگشت کامل به ایستادن تکرار ثبت می‌شود.",
};
const draftKey = "duel-settings";
function useDraft() {
  const { rows } = useHub(),
    entry = rows.find((x): x is Choice => x.type === "choice" && x.key === draftKey);
  return duelOptions(new URLSearchParams(entry?.value));
}
export function DuelNew() {
  const { run } = useHub(),
    draft = useDraft(),
    [move, setMove] = useState<DuelMove>(draft.move),
    [rounds, setRounds] = useState(draft.rounds),
    [time, setTime] = useState(draft.time);
  return (
    <Panel title="ایجاد دوئل" fallback={{ tab: "duel" }}>
      <form
        className="ph-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const params = new URLSearchParams({ exercise: move, rounds: String(rounds), time });
          if (
            await run(() =>
              editEntry<Choice>(draftKey, () => ({ type: "choice", key: draftKey, value: params.toString() }))
            )
          )
            visit({ tab: "duel", screen: "prepare", item: move, section: "draft" });
        }}
      >
        <img className="ph-arena" src={arena} alt="میدان رقابت" />
        <fieldset className="ph-group">
          <legend>حرکت مورد نظر را انتخاب کن</legend>
          <div className="ph-moves">
            {(Object.keys(duelMoves) as DuelMove[]).map((k) => (
              <button type="button" aria-pressed={move === k} key={k} onClick={() => setMove(k)}>
                <img src={moveArt[k]} alt="" />
                {duelMoves[k]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="ph-group">
          <legend>تعداد راندها</legend>
          <div className="ph-choices">
            {[1, 2, 3].map((n) => (
              <button type="button" aria-pressed={rounds === n} key={n} onClick={() => setRounds(n)}>
                {fa(n)}
              </button>
            ))}
          </div>
        </fieldset>
        <label>
          زمان برگزاری دوئل
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <p className="ph-note">
          هر راند ۶۰ ثانیه است. پیش‌نویس تا زمان ساخت اتاق در حساب روی این دستگاه می‌ماند.
        </p>
        <button className="ph-primary">
          <Icon name="bolt" />
          آماده‌سازی دوئل
        </button>
      </form>
    </Panel>
  );
}
export function DuelPrepare() {
  const { route } = useHub(),
    draft = useDraft(),
    move = getMove(route.item);
  const c = getCard(move)!,
    params = new URLSearchParams({
      new: "1",
      exercise: move,
      rounds: String(draft.rounds),
      time: draft.time,
    }),
    own = route.section === "draft";
  const [help, setHelp] = useState(false);
  return (
    <Panel title="آماده‌سازی دوئل" fallback={{ tab: "duel" }}>
      <div className="ph-prepare">
        <img className="ph-arena" src={arena} alt="" />
        <h3>{c.title}</h3>
        <button className="ph-training" onClick={() => setHelp(!help)} aria-expanded={help}>
          <img src={c.art} alt="" />
          <span>راهنمای اجرای حرکت</span>
          <Icon name="play" />
        </button>
        {help && <p>{guide[move]}</p>}
        <a
          className="ph-secondary"
          href={"./practice.html?exercise=" + (move === "push_up" ? "pushup" : move)}
        >
          تمرین با دوربین
        </a>
        <div className="ph-box">
          <h3>
            <Icon name="clock" />
            زمان شروع راند
          </h3>
          <strong dir="ltr">{own && draft.time ? draft.time : "— : —"}</strong>
          <p>
            {own
              ? fa(draft.rounds) + " راند · پیش‌نویس این دستگاه"
              : "اتاق نمونه · شروع رسمی پس از آمادگی هر دو نفر در اتاق آنلاین"}
          </p>
        </div>
        <a className="ph-primary" href={liveDuelUrl(own ? params : undefined)}>
          {own ? "ادامه و ثبت با حساب" : "مشاهدهٔ اتاق‌های آنلاین"}
        </a>
        <HubLink className="ph-preview-link" to={{ tab: "duel", screen: "match", item: move }}>
          مشاهدهٔ نمونهٔ دوئل فعال
        </HubLink>
      </div>
    </Panel>
  );
}
const participantNames = ["هلیا", "آرش"] as const;
export function DuelSpectator() {
  const { route, rows, run } = useHub(),
    move = getMove(route.item),
    card = getCard(move)!,
    key = "prediction:sample:" + move;
  const [text, setText] = useState(""),
    [edit, setEdit] = useState(false);
  const choice = rows.find((x): x is Choice => x.type === "choice" && x.key === key)?.value;
  const opinions = rows
    .filter((x): x is Opinion => x.type === "opinion" && x.item === move)
    .sort((a, b) => b.at - a.at);
  const pages = [
    ["match", "دوئل فعال"],
    ["history", "سوابق دوئل"],
    ["discuss", "نظرات"],
  ] as const;
  return (
    <Panel title={route.screen === "match" ? "دوئل چالشی" : "سوابق دوئل"} fallback={{ tab: "duel" }} wide>
      <nav className="ph-four" aria-label="جزئیات رقابت">
        {pages.map(([screen, label]) => (
          <HubLink
            key={screen}
            to={{ ...route, screen }}
            aria-current={route.screen === screen ? "page" : undefined}
          >
            {label}
          </HubLink>
        ))}
      </nav>
      <div
        className="ph-contest"
        style={{ backgroundImage: "linear-gradient(0deg,#0208199c,#010817c9),url(" + arena + ")" }}
      >
        {participantNames.map((name, i) => (
          <div key={name}>
            <img src={i ? athleteB : athleteA} alt="" />
            <b>{name}</b>
            <small>شرکت‌کنندهٔ نمونه</small>
          </div>
        ))}
        <strong lang="en">VS</strong>
      </div>
      {route.screen === "match" ? (
        <>
          <div className="ph-box">
            <h3>
              <Icon name="clock" />
              زمان شروع چالش
            </h3>
            <p>زمان شروع و نتیجه پس از پیوستن به اتاق واقعی مشخص می‌شوند.</p>
          </div>
          <div className="ph-training">
            <img src={card.art} alt="" />
            <span>{card.title}</span>
          </div>
          <a className="ph-primary" href={liveDuelUrl()}>
            ورود به اتاق‌های آنلاین
          </a>
        </>
      ) : route.screen === "history" ? (
        <section className="ph-box">
          <h3>سوابق دوئل‌های قبلی</h3>
          <div className="ph-grid2">
            {participantNames.map((name) => (
              <div key={name}>
                <b>{name}</b>
                <p>سابقهٔ تأییدشده‌ای در این نمونه وجود ندارد.</p>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          <section className="ph-box">
            <h3>پیش‌بینی برنده</h3>
            <div className="ph-choices">
              {[participantNames[0], "نزدیک به هم", participantNames[1]].map((v) => (
                <button
                  key={v}
                  aria-pressed={choice === v}
                  onClick={() =>
                    void run(() => editEntry<Choice>(key, () => ({ type: "choice", key, value: v })))
                  }
                >
                  {v}
                </button>
              ))}
            </div>
          </section>
          <section className="ph-box">
            <h3>
              <Icon name="chat" />
              نظرات
            </h3>
            {opinions.length ? (
              <ul className="ph-opinions">
                {opinions.map((o) => (
                  <li key={o.key}>
                    <b>نظر من</b>
                    <time>{new Date(o.at).toLocaleDateString("fa-IR")}</time>
                    <p>{o.text}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p>نظری روی این دستگاه ثبت نشده است.</p>
            )}
            {edit ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const clean = text.trim();
                  if (!clean) return;
                  const id = "comment:" + crypto.randomUUID();
                  if (
                    await run(() =>
                      editEntry<Opinion>(id, () => ({
                        key: id,
                        type: "opinion",
                        item: move,
                        text: clean,
                        at: Date.now(),
                      }))
                    )
                  ) {
                    setEdit(false);
                    setText("");
                  }
                }}
              >
                <label>
                  متن نظر
                  <textarea
                    autoFocus
                    required
                    maxLength={500}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                </label>
                <button className="ph-primary">ذخیرهٔ نظر روی دستگاه</button>
              </form>
            ) : (
              <button className="ph-primary" onClick={() => setEdit(true)}>
                <Icon name="send" />
                نوشتن نظر
              </button>
            )}
          </section>
          <p className="ph-note">نظر و پیش‌بینی این رقابت نمونه فقط روی دستگاه شما دیده می‌شود.</p>
        </>
      )}
    </Panel>
  );
}
