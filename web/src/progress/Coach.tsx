import { useState } from "react";
import { Icon } from "../components/Icon";
import { accountApi, RequestError } from "../account/api";
import { roomCode } from "../duels/links";
import { useHub } from "./context";
import { isLinkedChallenge, useChallengeAccess } from "./challengeAccess";
import { getCard } from "./catalog";
import { fa, mediaKey, type Challenge, type Choice } from "./model";
import { backTo, embedded } from "./navigation";
import { editEntry } from "./storage";
import { HubLink, Panel, SavedFile } from "./ui";
import sunrise from "../assets/progress/coach-sunrise.png";
import trophy from "../assets/progress/coach-winner.png";
import growth from "../assets/progress/coach-growth.png";
import "./coach.css";

function CoachSearch() {
  const [id, setId] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  async function lookup() {
    const key = id.trim();
    if (!roomCode.test(key)) {
      setStatus("شناسهٔ کامل عضو را وارد کنید.");
      return;
    }
    if (embedded()) {
      location.assign("/native-coach?member=" + encodeURIComponent(key));
      return;
    }
    setStatus("");
    setBusy(true);
    try {
      const member = await accountApi<{ id: string; displayName: string | null }>("/coach/users/" + key);
      setStatus(member.displayName ?? member.id);
    } catch (e) {
      setStatus(
        e instanceof RequestError && e.status === 403
          ? "این جست‌وجو به حساب مربی نیاز دارد."
          : e instanceof RequestError && e.status === 404
          ? "عضوی با این شناسه در فهرست شما پیدا نشد."
          : e instanceof Error
          ? e.message
          : "ارتباط با سرویس برقرار نشد."
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="ph-box"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void lookup();
      }}
    >
      <label>
        جست‌وجوی عضو با شناسه
        <input
          value={id}
          dir="ltr"
          maxLength={36}
          required
          onChange={(e) => {
            setId(e.target.value);
            setStatus("");
          }}
        />
      </label>
      <button className="ph-secondary" disabled={busy}>
        <Icon name="search" />
        {busy ? "در حال جست‌وجو…" : "جست‌وجوی عضو"}
      </button>
      {status && <p role="status">{status}</p>}
    </form>
  );
}

const portraits = Object.values(import.meta.glob<string>("../assets/achievements/avatar-54-*.png", {eager:true, import:"default", query:"?url"}));
const sampleScores = [80,75,73,70,65];
const stats = [
  ["heart", "افراد علاقه‌مند به چالش", 1500], ["people","شرکت‌کنندگان",1200],
  ["growth","افراد فعال",700], ["trophy","تکمیل‌کنندگان",500],
] as const;
const dialogs = { members:"نفرات برتر چالش", message:"ارسال پیام با اشکال عمومی", video:"به‌روزرسانی ویدئوی چالش", ad:"رزرو تبلیغات", notification:"تبلیغ نوتیفیکیشن" };

export function Coach({ challenge }: { challenge?: Challenge }) {
  const { route } = useHub();
  if (challenge?.publication) return <AccountCoach item={route.item} challenge={challenge}/>;
  if (challenge?.mode === "public") return <Dashboard scope={challenge.key} challenge={challenge}/>;
  if (!challenge && isLinkedChallenge(route.item)) return <AccountCoach item={route.item}/>;
  if (!challenge && route.item === "morning") return <Dashboard scope="sample-morning" sample/>;
  return <Panel title="مدیریت چالش"><p>مدیریت این چالش برای شما در دسترس نیست.</p></Panel>;
}

function AccountCoach({ item,challenge }: {item:string;challenge?:Challenge}) {
  const gate = useChallengeAccess(item);
  if (!gate.live || gate.error || gate.access && !gate.access.coach) return <Panel title="مدیریت چالش">
    <p>{gate.error || "این بخش مختص برگزارکنندهٔ چالش است."}</p>
  </Panel>;
  if (!gate.access?.coach) return <p role="status">در حال بررسی دسترسی مربی…</p>;
  return <Dashboard scope={gate.access.viewerId + ":" + gate.access.challengeId} count={gate.access.coach.participantCount} challenge={challenge}/>;
}

function Dashboard({ scope, challenge, sample = false, count }: {
  scope:string; challenge?: Challenge; sample?:boolean; count?:number;
}) {
  const { route, rows, run } = useHub();
  const [dialog, setDialog] = useState<keyof typeof dialogs>();
  const [text, setText] = useState("");
  const messageKey = "announcement:" + scope;
  const draft = (key:string) => rows.find((e):e is Choice=>e.key === key && e.type === "choice")?.value;
  const saved = draft(messageKey);
  function open(which:keyof typeof dialogs) {
    setText(which === "message" ? saved ?? "" : draft(which + ":" + scope) ?? "");
    setDialog(which);
  }
  const title = challenge?.title ?? getCard(route.item)?.title;
  return <section className="coach-dash" aria-label="داشبورد مربی">
    <header>
      <button type="button" aria-label="بازگشت" onClick={()=>backTo({tab:"challenges"})}><Icon name="left"/></button>
      <h2 dir="auto">{route.item === "morning" ? <>Club <em>5 AM</em></> : title}</h2>
      <p>داشبورد مربی | مدیریت چالش{sample ? " · نمونه" : challenge?.publication ? " · منتشرشده" : challenge ? " · پیش‌نویس" : ""}</p>
    </header>
    <div className="coach-hero coach-tile">
      <img src={sunrise} alt=""/>
      <span className="coach-ad-label"><Icon name="bolt"/>تبلیغ اصلی</span>
      <strong>قدرت نظم،<br/>آغاز یک <em>زندگی بهتر!</em></strong>
    </div>
    <button className="coach-alert coach-tile" type="button" onClick={()=>open("notification")}>
      <Icon name="right"/><span>یادت نره هر روز تمرینتو ارسال کنی!</span>
      <b className="coach-ad-label">تبلیغ نوتیفیکیشن</b><Icon name="bell"/>
    </button>
    <dl className="coach-stats" dir="ltr">
      {stats.map(([icon, label, value]) => <div key={icon} className="coach-tile">
        <dt><Icon name={icon}/><span dir="rtl">{label}</span></dt>
        <dd>{sample ? fa(value) : icon === "people" && count !== undefined ? fa(count) : "—"}</dd>
      </div>)}
    </dl>
    <section className="coach-top coach-tile">
      <img src={trophy} alt=""/>
      <h3><Icon name="star"/>نفرات برتر چالش</h3>
      <p>کسانی که بیش از ۵۰٪ چالش را گذرانده‌اند</p>
      {sample ? <ol dir="ltr">{sampleScores.map((score,i)=><li key={score}>
        <img src={portraits[i]} alt=""/><b>{fa(score)}٪</b>
      </li>)}</ol> : <small>هنوز آماری برای نمایش ثبت نشده است.</small>}
      <button type="button" onClick={()=>open("members")}><Icon name="right"/>مشاهده همه</button>
    </section>
    <section className="coach-ad coach-tile">
      <img src={growth} alt=""/>
      <span className="coach-ad-label"><Icon name="bolt"/>تبلیغ جایگاه ۱</span>
      <h3>جایگاه ویژه تبلیغات<br/>در <b lang="en">WINEXT</b></h3>
      <button type="button" className="coach-ad-label" onClick={()=>open("ad")}><Icon name="right"/>رزرو تبلیغات</button>
    </section>
    <section className="coach-manage coach-tile">
      <h3><span aria-hidden="true">⚙︎</span>مدیریت چالش</h3>
      <div>
        <button type="button" onClick={()=>open("message")}>
          <Icon name="chat"/><strong>ارسال پیام با اشکال عمومی</strong><small>ارتباط با اعضای چالش</small><Icon name="right"/>
        </button>
        <button type="button" onClick={()=>open("video")}>
          <Icon name="exchange"/><strong>بروزرسانی ویدئو چالش</strong><small>آپلود ویدئوی جدید برای چالش</small><Icon name="right"/>
        </button>
      </div>
    </section>
    <footer className="coach-tile">با هم، قوی‌تر از همیشه</footer>
    {dialog && <Panel title={dialogs[dialog]} close={()=>setDialog(undefined)}>
      {dialog === "members" ? <>
        {sample ? <ol className="coach-people">{sampleScores.map((score,i)=>
          <li key={score}><img src={portraits[i]} alt=""/>شرکت‌کنندهٔ نمونهٔ {fa(i+1)}<b>{fa(score)}٪</b></li>)}</ol>
          : <p>{count === undefined ? "آمار اعضا بعد از انتشار چالش در دسترس قرار می‌گیرد." : fa(count) + " شرکت‌کننده"}</p>}
        <CoachSearch/>
      </> : dialog === "video" ? <>
        {challenge ? <HubLink className="ph-secondary" to={{ screen:"public", item:challenge.key }}>به‌روزرسانی ویدئو و جلسه‌ها</HubLink>
          : <><p>ویدئو به‌صورت پیش‌نویس روی این دستگاه ذخیره می‌شود.</p>
            <SavedFile id={mediaKey(scope,"intro")} label="انتخاب ویدئوی معرفی" accept="video" limits={120}/></>}
        {(challenge || sample) && <HubLink className="ph-secondary" to={{screen:"day",item:route.item}}>مشاهدهٔ صفحهٔ روز اول</HubLink>}
      </> : <form className="ph-form" onSubmit={async e=>{
        e.preventDefault();
        const key=dialog==="message" ? messageKey : dialog+":"+scope;
        if (text.trim() && await run(()=>editEntry<Choice>(key,()=>({key,type:"choice",value:text.trim()})),
          "پیش‌نویس روی این دستگاه ذخیره شد.")) setDialog(undefined);
      }}>
        <label htmlFor="coach-draft">{dialog==="message" ? "پیش‌نویس پیام" : "متن درخواست تبلیغ"}</label>
        <textarea id="coach-draft" maxLength={1000} value={text} onChange={e=>setText(e.target.value)} required/>
        <p>ذخیره روی این دستگاه انجام می‌شود. {dialog==="message" ? "پیامی برای اعضا ارسال نمی‌شود." : "رزرو قطعی و پرداخت انجام نمی‌شود."}</p>
        <button type="submit" className="ph-primary" disabled={!text.trim()}>ذخیرهٔ پیش‌نویس</button>
      </form>}
    </Panel>}
  </section>;
}
