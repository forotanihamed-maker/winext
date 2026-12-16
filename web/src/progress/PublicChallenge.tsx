import { useEffect, useRef, useState } from "react";
import { accountApi } from "../account/api";
import { uploadEvidence } from "../achievements/api";
import { refreshChallenges, type PickedFile } from "./accountChallenges";
import { useHub } from "./context";
import { DayStrip } from "./DayStrip";
import { fa, type Challenge, type Publication } from "./model";
import { visit } from "./navigation";
import { mediaUrl, publicationLabels, publicDraft, type Detail } from "./publicChallenges";
import { editEntry } from "./storage";
import { HubLink, Panel, SavedFile } from "./ui";

const dateFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle:"medium",timeStyle:"short", timeZone:"Asia/Tehran" });
function useDetail(id: string) {
  const [detail,setDetail] = useState<Detail>();
  const [error,setError] = useState("");
  const [attempt,setAttempt] = useState(0);
  useEffect(()=>{
    let active = true;
    accountApi<Detail>("/public-challenges/"+id).then(data=>{
      if (active) setDetail(data);
    }).catch(e=>{ if (active) setError(e.message); });
    return ()=>{ active=false; };
  },[id,attempt]);
  const message = error ? <p className="ph-error" role="alert">{error}
    <button onClick={()=>{setError("");setAttempt(n=>n+1);}}>تلاش دوباره</button></p>
    : !detail && <p role="status">در حال دریافت اطلاعات چالش…</p>;
  return {detail,message};
}

export function Presentation({item}:{item:Publication}) {
  return <section className="ph-public-summary">
    <div>{item.logoId && item.status!=="rejected" && item.status!=="expired" &&
      <img className="ph-public-logo" src={mediaUrl(item.logoId)} alt=""/>}
      <div><h3 dir="auto">{item.title}</h3>
        <small>{item.category} · {fa(item.days)} روز · ماندگاری {fa(item.months)} ماه</small></div>
    </div>
    <p>شروع به وقت تهران · {dateFormat.format(new Date(item.startsAt))}</p>
    {item.status!=="rejected" && item.status!=="expired" &&
      <video src={mediaUrl(item.introId)} preload="metadata" playsInline controls aria-label="معرفی چالش"/>}
  </section>;
}

function LessonPreview({lesson}:{lesson:Detail["lessons"][number]}) {
  return <section className="ph-glass ph-public-summary">
    <h3>روز {fa(lesson.day)} · {lesson.title}</h3>
    <video src={mediaUrl(lesson.videoId)} controls playsInline preload="metadata" aria-label="ویدئوی جلسه"/>
    <ul className="ph-list">{lesson.exercises.map((x,i)=>
      <li key={i}>{x.title} · {fa(x.count)} {x.format==="video" ? "ویدئو" : "عکس"}</li>)}</ul>
  </section>;
}

export function PublicationReview({id}:{id:string}) {
  const {detail,message} = useDetail(id);
  const {notice,run} = useHub();
  const [day,setDay] = useState(1);
  const [note,setNote] = useState("");
  const [logo,setLogo] = useState<PickedFile>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const locked = useRef(false);
  async function decide(decision: "approved"|"changes_requested"|"rejected") {
    if (!detail?.reviewer || locked.current) return;
    if (decision!=="approved" && !note.trim()) { setError("دلیل این تصمیم را برای مربی بنویسید."); return; }
    locked.current=true;
    setBusy(true);
    setError("");
    try {
      const file = decision==="approved" && detail.logoRequested ? logo : null;
      if (file) await uploadEvidence(file.id,file.file,"challenge_logo");
      await accountApi("/admin/public-challenges/"+id+"/review","PUT",{
        revision:detail.revision,decision,note:decision==="approved" ? undefined : note,logoId:file?.id,
      });
      visit({tab:"challenges"},true);
      refreshChallenges();
      notice(decision==="approved" ? "چالش منتشر شد." : "نتیجهٔ بررسی برای مربی ثبت شد.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "ثبت تصمیم ممکن نشد.");
    } finally { locked.current=false; setBusy(false); }
  }
  async function edit() {
    if (!detail?.owner || detail.status!=="changes_requested") return;
    const c = publicDraft(detail.viewerId,detail);
    if (await run(()=>editEntry<Challenge>(c.key,old=>old ?? c))) visit({screen:"public",item:c.key},true);
  }
  return <Panel title={detail?.reviewer ? "بررسی چالش عمومی" : "وضعیت چالش عمومی"}>
    {message}
    {detail && <div className="ph-form">
      <strong className="ph-note">{publicationLabels[detail.status]}</strong>
      {detail.note && <div className="ph-box"><h3>پیام مدیر</h3><p dir="auto">{detail.note}</p></div>}
      {detail.owner && detail.status==="changes_requested" &&
        <button className="ph-primary" onClick={()=>void edit()}>اصلاح و ارسال دوباره</button>}
      <Presentation item={detail}/>
      {detail.logoRequested && !detail.logoId && <small>مربی درخواست طراحی لوگو داده است.</small>}
      {detail.lessons.length>0 && <>
        <label>پیش‌نمایش جلسه
          <select value={day} onChange={event=>setDay(Number(event.target.value))}>
            {detail.lessons.map(l=><option key={l.day} value={l.day}>روز {fa(l.day)} · {l.title}</option>)}
          </select>
        </label>
        <LessonPreview lesson={detail.lessons[day-1]} key={day}/>
      </>}
      {detail.reviewer && <fieldset className="ph-group ph-form" disabled={busy}>
        <legend>نتیجهٔ بررسی</legend>
        {detail.logoRequested && <SavedFile id={"design:"+id} label="انتخاب لوگوی طراحی‌شده" accept="image"
          accountFile={{savedId:null,selected:logo?.file,busy:setBusy,choose:file=>setLogo({id:crypto.randomUUID(),file})}}/>}
        <label>توضیح برای مربی
          <textarea maxLength={1500} placeholder="برای درخواست اصلاح یا رد، دلیل را بنویسید" value={note}
            onChange={e=>setNote(e.target.value)}/>
        </label>
        {error && <p role="alert" className="ph-error">{error}</p>}
        <button className="ph-primary" disabled={detail.logoRequested && !logo} onClick={()=>void decide("approved")}>تأیید و انتشار</button>
        <div className="ph-grid2">
          <button className="ph-secondary" onClick={()=>void decide("changes_requested")}>درخواست اصلاح</button>
          <button className="ph-secondary" onClick={()=>void decide("rejected")}>رد چالش</button>
        </div>
      </fieldset>}
    </div>}
  </Panel>;
}

export function PublicCalendar({item}:{item:Publication}) {
  const {route} = useHub();
  const {detail,message} = useDetail(item.id);
  const day = Math.min(route.day,item.days);
  const lesson = detail?.lessons.find(x=>x.day===day);
  return <div className="ph-scenic"><section className="ph-scenic-shell">
    <header className="ph-day-head">
      {item.logoId && <img src={mediaUrl(item.logoId)} alt=""/>}
      <div className="ph-day-heading"><small>چالش عمومی · {item.category}</small><h2>{item.title}</h2>
        <p>شروع · {dateFormat.format(new Date(item.startsAt))}</p></div>
    </header>
    {message}
    {detail && (detail.owner || detail.access?.state==="member" ? <>
      <DayStrip days={item.days}/>
      {lesson ? <LessonPreview lesson={lesson}/> :
        <p className="ph-box">زمان انتشار جلسهٔ روز {fa(day)} هنوز نرسیده است.</p>}
    </> : <HubLink className="ph-secondary" to={{ screen:"intro",item:route.item }}>معرفی و ورود به چالش</HubLink>)}
  </section></div>;
}
