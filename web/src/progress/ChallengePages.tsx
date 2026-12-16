import { invitationPattern, isLinkedChallenge, useChallengeAccess } from "./challengeAccess";
import { DayStrip } from "./DayStrip";
import { GrowthCard } from "./GrowthCard";
import { ChallengeHonors } from "./ChallengeHonors";
import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { ProfileLink } from "../profile/ProfileLink";
import { getCard } from "./catalog";
import { blankList, checklistKey, fa, mediaKey, today } from "./model";
import type { Challenge, Checklist, Participation, Publication } from "./model";
import { Presentation, PublicCalendar } from "./PublicChallenge";
import { editEntry } from "./storage";
import { HubLink, Panel, SavedFile } from "./ui";
import { useHub } from "./context";
import introArt from "../assets/progress/intro-film.webp";
import training from "../assets/progress/training.webp";
import clubArt from "../../../mobile/assets/challenge/morning-club.webp";
import { roomCode } from "../duels/links";
import { embedded, visit } from "./navigation";
import { accountApi } from "../account/api";
import { type FixedDay, refreshChallenges, supportLabels } from "./accountChallenges";
import { useLocalFile } from "./useLocalFile";

export function Intro({publication}:{publication?:Publication}) {
  const { route, run } = useHub(),
    card = route.item.startsWith("published:") && isLinkedChallenge(route.item)
      ? {id:route.item,type:"challenge" as const,title:publication?.title ?? "چالش عمومی"} : getCard(route.item),
    [reading, setReading] = useState(false);
  const gate=useChallengeAccess(route.item);
  useEffect(() => {
    if (gate.live && gate.access?.coach) visit({ screen:"coach", item:route.item }, true);
  }, [gate.live, gate.access, route.item]);
  const received=new URLSearchParams(location.search).get("inv") ?? "";
  if (!card || card.type !== "challenge")
    return (
      <Panel title="معرفی چالش">
        <p>چالش پیدا نشد.</p>
      </Panel>
    );
  const club = card.id === "morning";
  const required=gate.access?.invitesRequired ?? 3, accepted=gate.access?.acceptedInvites ?? 0;
  const canStart = gate.bound
    ? gate.live && (gate.access?.state === "can_join" || gate.access?.state === "member")
    : gate.paid === true;
  const login = new URLSearchParams({view:"account",next:"challenge",item:card.id});
  if (invitationPattern.test(received)) login.set("inv", received);
  const inviteAction=(title:string)=>gate.live && gate.bound
    ? <button className="ph-secondary" disabled={gate.busy} onClick={()=>void gate.invite()}>{title}<Icon name="plus"/></button>
    : <ProfileLink section="invite" className="ph-secondary">{title}<Icon name="right"/></ProfileLink>;
  return (
    <Panel title="معرفی چالش" close={embedded() && route.section === "sport" ? () => location.assign("/") : undefined}>
      {publication ? <Presentation item={publication}/> : !card.id.startsWith("published:") && <button
        className="ph-film"
        aria-label="راهنمای چالش"
        aria-expanded={reading}
        onClick={() => setReading(!reading)}
        style={{ backgroundImage: "linear-gradient(0deg,#020b2490,transparent),url(" + introArt + ")" }}
      >
        <span className="ph-play">
          <Icon name="info" />
        </span>
        <strong>{card.title}</strong>
      </button>}
      {reading && (
        <div className="ph-copy">
          <h3>{card.title}</h3>
          <p>
            {club
              ? "هر روز یک تمرین ورزشی و یک کار برای رشد ذهنی دارد. با انتخاب روز، آموزش و فهرست گزارش‌ها را می‌بینید."
              : "یک کار کوچک انتخاب کنید و آن را هر روز تکرار کنید. مراحل و فعالیت‌های هر روز از داخل چالش باز می‌شوند."}
          </p>
        </div>
      )}
      {gate.error && <p role="alert">{gate.error} <button onClick={()=>void gate.refresh()}>تلاش دوباره</button></p>}
      {gate.bound && !gate.live && <a className="ph-secondary" href={"?" + login}>ورود برای {invitationPattern.test(received) ? "پذیرش دعوت چالش" : "شرکت در چالش"}</a>}
      <p className="ph-note">{gate.bound ? (gate.live ? "وضعیت عضویت حساب شما" : "برای بررسی عضویت وارد حساب شوید.") : gate.paid ? "نمونهٔ ورود با اشتراک پرو روی این دستگاه" : "پیش‌نمایش ورود با حساب عادی"}</p>
      {invitationPattern.test(received) && gate.bound && gate.live && <div className="ph-box">
        <button disabled={gate.busy} onClick={()=>void gate.accept(received)}>پذیرش دعوت چالش</button>
      </div>}
      {(!gate.bound || gate.live && gate.paid !== undefined) && (gate.paid ? (
        <div className="ph-box">
          <h3>
            <Icon name="people" />
            دعوت از دوستان (اختیاری)
          </h3>
          <p>با دعوت از دوستت، تجربهٔ چالش جذاب‌تر می‌شود.</p>
          {inviteAction("دعوت از یک دوست")}
        </div>
      ) : (
        <>
          <ol className="ph-invites">
            {["اول", "دوم", "سوم"].map((n, i) => (
              <li key={n}>
                <b>{fa(i + 1)}</b>
                <span>دعوت از دوست {n}</span>
                {i<accepted ? <b>پذیرفته شد</b> : inviteAction("دعوت کردن")}
              </li>
            ))}
          </ol>
          <p className="ph-note">{accepted>=required ? "دعوت‌ها تکمیل شد. آمادهٔ شروعی!" : "برای شروع این چالش، "+fa(required)+" دوست خود را دعوت کنید."}<br/>{fa(Math.min(accepted,required))} از {fa(required)} دعوت پذیرفته شده</p>
        </>
      ))}
      {gate.link && <label className="ph-box">لینک دعوت این چالش<input dir="ltr" readOnly value={gate.link} onFocus={e=>e.target.select()}/></label>}
      {gate.paid && <p className="challenge-motto"><Icon name="bolt"/> تو نسخهٔ قوی‌تری از دیروز خودتی <small>هر چالش یک قدم دیگر به سمت اهدافت است.</small></p>}
      {canStart ? (
        <button
          type="button"
          className="ph-primary"
          disabled={gate.busy}
          onClick={async () => {
            if (!(await gate.join())) return;
            if (gate.bound) { visit({screen:"day",item:card.id}); if (publication) refreshChallenges(); return; }
            const item = card.id,
              key = "participation:" + item;
            if (
              await run(() =>
                editEntry<Participation>(
                  key,
                  (old) =>
                    old ?? { key, type: "participation", item, title: card.title, start: today(), days: 5 }
                )
              )
            )
              visit({ screen: "day", item });
          }}
        >
          بزن بریم <Icon name="double-right" />
        </button>
      ) : (
        <>
          {gate.access?.state==="history_only" && <p>برای ادامهٔ این چالش، اشتراک خود را تمدید کنید.</p>}
          <button disabled className="ph-primary">
            <Icon name="lock" />
            بزن بریم
          </button>
          {!gate.bound && <HubLink className="ph-preview-link" to={{ screen: "day", item: card.id }}>
            مشاهدهٔ نمونهٔ روز اول
          </HubLink>}
        </>
      )}
    </Panel>
  );
}

export function ChallengeDay({ challenge }: { challenge?: Challenge }) {
  const { route,viewerId } = useHub();
  if (challenge?.publication) {
    const item = challenge.publication;
    if (item.status !== "approved")
      return <HubLink className="ph-secondary" to={{screen:"intro",item:challenge.key}}>مشاهدهٔ وضعیت چالش</HubLink>;
    if (route.screen === "honors" && item.joined && viewerId)
      return <ChallengeHonors scope={viewerId+":"+item.id}/>;
    return <PublicCalendar item={item}/>;
  }
  if (!challenge && isLinkedChallenge(route.item)) return <MemberDay key={route.item} item={route.item} />;
  if (challenge?.fixed) {
    if (route.screen === "honors" && challenge.start)
      return <ChallengeHonors scope={challenge.fixed.viewerId + ":" + route.item} />;
    return <FixedCalendar challenge={challenge} />;
  }
  if (route.screen === "honors") return <ChallengeHonors scope={route.item}/>;
  return <DayContent challenge={challenge} />;
}
function CategoryMark({ category }: { category: string }) {
  const icon = category === "رشد ذهنی" ? "growth" : category === "آرامش درونی" ? "lotus" :
    category === "ورزش" ? "sprint" : "target";
  return <span className="ph-category-mark" aria-hidden="true"><Icon name={icon} /></span>;
}
function FixedCalendar({ challenge }: { challenge: Challenge }) {
  const { route } = useHub();
  const path = "/fixed-challenges/" + challenge.fixed!.id;
  const [record, setRecord] = useState<FixedDay>();
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const day = Math.min(route.day, challenge.days);
  useEffect(() => {
    if (!challenge.start) return;
    let active = true;
    void accountApi<FixedDay>(path + "/days/" + day)
      .then(data => { if (active) setRecord(data); })
      .catch(() => { if (active) setError("خواندن فعالیت این روز ممکن نشد."); });
    return () => { active = false; };
  }, [path, challenge.start, day, attempt]);
  async function join() {
    if (joining) return;
    setJoining(true);
    setError("");
    try {
      await accountApi(path + "/join", "PUT");
      refreshChallenges();
    } catch {
      setError("عضویت ثبت نشد. دوباره تلاش کنید.");
      setJoining(false);
    }
  }
  return <div className="ph-scenic">
    <section className="ph-scenic-shell">
      <header className="ph-day-head">
        <CategoryMark category={challenge.category}/>
        <div className="ph-day-heading">
          <small>چالش ثابت وینکست</small><h2>{challenge.title}</h2>
          <p>{challenge.category} · {fa(challenge.days)} روز</p>
        </div>
      </header>
      {!challenge.start ? <button className="ph-primary" disabled={joining} onClick={join}>
        {joining ? "در حال عضویت…" : "پیوستن به چالش"}
      </button> : <>
        <DayStrip days={challenge.days} />
        <section className="ph-glass">
          <h3>فعالیت روز {fa(day)}</h3>
          {record ? <p dir="auto" className="ph-fixed-activity">{record.activity}</p> :
            !error && <p role="status">در حال خواندن فعالیت…</p>}
        </section>
      </>}
      {error && <p className="ph-error" role="alert">{error}
        {challenge.start && <button onClick={()=>{setError(""); setAttempt(n=>n+1);}}>تلاش دوباره</button>}</p>}
    </section>
  </div>;
}
function MemberDay({ item }: {item: string}) {
  const gate = useChallengeAccess(item);
  const { route } = useHub();
  useEffect(() => {
    if (gate.live && gate.access?.coach) visit({ screen:"coach", item }, true);
  }, [gate.live, gate.access, item]);
  if (gate.live && gate.access?.state === "member" && roomCode.test(gate.access.viewerId) && roomCode.test(gate.access.challengeId)) {
    const scope = gate.access.viewerId + ":" + gate.access.challengeId;
    return route.screen === "honors" ? <ChallengeHonors scope={scope}/> : <DayContent reportScope={scope}/>;
  }
  return <section className="ph-box">
    <h2>{getCard(item)?.title}</h2>
    <p role="status">{gate.error || (!gate.live ? "برای دیدن روزهای چالش وارد حساب شوید."
      : gate.access?.state === "history_only" ? "برای ادامهٔ این چالش، اشتراک خود را تمدید کنید."
      : gate.access ? "ابتدا از معرفی چالش به آن بپیوندید." : "در حال بررسی عضویت…")}</p>
    <HubLink className="ph-secondary" to={{screen:"intro",item}}>معرفی و ورود به چالش</HubLink>
  </section>;
}
function DayContent({ challenge, reportScope }: { challenge?: Challenge; reportScope?: string }) {
  const { route, rows, run } = useHub(),
    card = getCard(route.item),
    item = challenge?.key ?? card?.id ?? "",
    days = challenge?.days ?? 5;
  const day = Math.min(route.day, days),
    key = checklistKey(reportScope ?? item, day),
    list = rows.find((x): x is Checklist => x.type === "checklist" && x.key === key) ?? blankList(key);
  const title = challenge?.title || card?.title || "چالش شخصی من",
    personal = challenge?.mode === "private";
  const [adding, setAdding] = useState(false),
    [name, setName] = useState(""),
    [lessonOpen, setLessonOpen] = useState(false),
    [slot, setSlot] = useState("");
  const logo = useLocalFile(mediaKey(item, "logo")),
    lessonVideo = useLocalFile(mediaKey(item, "lesson-" + day));
  if (!item)
    return (
      <Panel title="چالش">
        <p>این چالش در دستگاه پیدا نشد.</p>
      </Panel>
    );
  const modify = (change: (l: Checklist) => Checklist, msg?: string) =>
    run(() => editEntry<Checklist>(key, (current) => change(current ?? blankList(key))), msg);
  const session = challenge?.lessons[day],
    sampleItems = [
      { title: "تمرین ورزشی", format: "video" as const },
      { title: "خلاصه‌نویسی کتاب", format: "photo" as const },
      { title: "مطالعهٔ کتاب", format: "photo" as const },
    ];
  const reports = personal
    ? [
        { title: "ارسال ویدئو", format: "video" as const },
        { title: "ارسال عکس", format: "photo" as const },
      ]
    : session
    ? session.exercises
    : sampleItems;
  const reportTargets = reports.flatMap((r, i) =>
    Array.from({ length: "count" in r ? Number(r.count) : 1 }, (_, n) => ({
      name: r.title + ("count" in r && Number(r.count) > 1 ? " " + fa(n + 1) : ""),
      format: r.format,
      id: mediaKey(reportScope ?? item, "report-" + day + "-" + ("id" in r ? r.id : i) + "-" + n),
    }))
  );
  return (
    <div className="ph-scenic">
      <section className="ph-scenic-shell">
        <header className={"ph-day-head" + (item === "morning" && route.section === "mind" ? " with-growth" : "")}>
          {item === "morning" && route.section === "mind" ? <GrowthCard /> :
            challenge?.account && !challenge.account.logoId ? <CategoryMark category={challenge.category}/> :
            <img src={challenge?.account?.logoId ? "/api/media/" + challenge.account.logoId + "/content" :
              logo.url ?? (personal ? training : card?.art ?? clubArt)} alt="لوگوی چالش" />}
          <div className="ph-day-heading">
            <small>{challenge?.account ? supportLabels[challenge.account.status] : personal ? "خصوصی" : challenge ? "پیش‌نویس این دستگاه" : reportScope ? "چالش عمومی" : "چالش نمونه"}</small>
            <h2>{title}</h2>
            <p>{personal ? challenge?.rules : "هر روز برای ساختن نسخهٔ بهتر خودت"}</p>
          </div>
        </header>
        <div className="ph-day-meta">
          <span>
            <Icon name="sprint" />
            دسته · {challenge?.category ?? "ورزش"}
          </span>
          <span>
            <Icon name="calendar-check" />
            چالش {fa(days)} روزه
          </span>
        </div>
        <DayStrip days={days} />
        {personal ? (
          <section className="ph-glass">
            <h3>
              <Icon name="list" />
              چک‌لیست کارهای امروز
            </h3>
            <ul className="ph-checks">
              {list.tasks.map((t) => (
                <li key={t.id}>
                  <label>
                    <input
                      key={String(t.done)}
                      type="checkbox"
                      defaultChecked={t.done}
                      onChange={async (e) => {
                        const control = e.currentTarget,
                          done = control.checked;
                        if (
                          !(await modify((l) => ({
                            ...l,
                            confirmed: false,
                            tasks: l.tasks.map((x) => (x.id === t.id ? { ...x, done } : x)),
                          })))
                        )
                          control.checked = t.done;
                      }}
                    />
                    {t.title}
                  </label>
                </li>
              ))}
            </ul>
            {adding ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const title = name.trim();
                  if (!title) return;
                  const id = crypto.randomUUID();
                  if (
                    await modify((l) => ({
                      ...l,
                      confirmed: false,
                      tasks: [...l.tasks, { title, id, done: false }],
                    }))
                  ) {
                    setAdding(false);
                    setName("");
                  }
                }}
              >
                <label>
                  نام کار
                  <input
                    autoFocus
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <button className="ph-primary">ثبت کار</button>
              </form>
            ) : (
              <button className="ph-secondary" onClick={() => setAdding(true)}>
                <Icon name="plus" />
                افزودن کار
              </button>
            )}
            {list.tasks.length > 0 && (
              <button
                className="ph-secondary"
                disabled={list.confirmed || !list.tasks.every((x) => x.done)}
                onClick={() =>
                  void modify(
                    (l) => ({ ...l, confirmed: l.tasks.length > 0 && l.tasks.every((t) => t.done), confirmedAt: Date.now() }),
                    "چک‌لیست امروز ذخیره شد."
                  )
                }
              >
                {list.confirmed ? "چک‌لیست ثبت شد" : "ثبت چک‌لیست"}
              </button>
            )}
          </section>
        ) : (
          <section className="ph-glass">
            <h3 className="ph-lesson-title"><Icon name="play" />آموزش روز {fa(day)}</h3>
            <button
              className="ph-training"
              aria-expanded={lessonOpen}
              onClick={() => setLessonOpen(!lessonOpen)}
            >
              <img src={training} alt="" />
              <span>
                {session?.title || (item === "morning" && day === 1 ? "حرکت اصلی امروز: شنا سوئدی" : "حرکت و تمرین امروز")}
                <br />
                <small>{item === "morning" && day === 1 ? "۳ ست، هر ست ۱۰ تکرار" : "مشاهدهٔ آموزش"}</small>
              </span>
              <Icon name="play" />
            </button>
            {lessonOpen && (
              <div className="ph-copy">
                {session ? (
                  <p>{session.title}</p>
                ) : (
                  <p>
                    یک هدف برای امروز بنویسید، تمرین را در حد توان انجام دهید و پس از پایان، گزارش همان روز را
                    انتخاب کنید.
                  </p>
                )}
                {lessonVideo.url && (
                  <video controls playsInline src={lessonVideo.url} aria-label="ویدئوی جلسه" />
                )}
              </div>
            )}
          </section>
        )}
        <section className="ph-glass">
          <h3>
            <Icon name="send" />
            ارسال تمرینات
          </h3>
          <div className="ph-report-tabs">
            {reportTargets.map((r) => (
              <button
                key={r.id}
                aria-label={r.name}
                data-format={r.format}
                aria-pressed={slot === r.id}
                onClick={() => setSlot(slot === r.id ? "" : r.id)}
              >
                <Icon name={r.format === "video" ? "weights" : "learn"} />
                <span>{r.name}</span>
                <small className="ph-report-action">{r.format === "video" ? "ارسال ویدئو" : "ارسال عکس"}</small>
                {rows.some((x) => x.key === r.id) && <Icon name="check" />}
              </button>
            ))}
          </div>
          {reportTargets
            .filter((r) => r.id === slot)
            .map((r) => (
              <div key={r.id}>
                <SavedFile
                  id={r.id}
                  accept={r.format === "video" ? "video" : "image"}
                  label={r.format === "video" ? "انتخاب ویدئوی تمرین" : "انتخاب عکس تمرین"}
                />
                <small>گزارش خصوصی روی این دستگاه ذخیره می‌شود.</small>
              </div>
            ))}
        </section>
        <div className="ph-day-promo">
          <small lang="en">♛ PREMIUM</small>
          <h3>با قدرت ادامه بده!</h3>
          <p>هر قدم کوچک، فردایی بهتر می‌سازد</p>
          {day < days && (
            <HubLink to={{ ...route, day: day + 1 }}>
              مشاهدهٔ روز بعد <Icon name="double-right" />
            </HubLink>
          )}
        </div>
        {!personal && (
          <div className="ph-day-links">
            {item === "morning" && route.section !== "mind" && (
              <HubLink to={{ ...route, section: "mind" }}>رشد ذهنی</HubLink>
            )}
            <HubLink to={{ ...route, screen: "honors" }}>عکس یادگاری و عملکرد</HubLink>
            {challenge?.status === "prepared" && <HubLink to={{ screen: "coach", item }}>مدیریت چالش</HubLink>}
          </div>
        )}
      </section>
    </div>
  );
}
