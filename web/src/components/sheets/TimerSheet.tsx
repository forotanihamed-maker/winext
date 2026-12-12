import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import { faNumber, faTime } from "../../lib/preview";
import { durations, remaining } from "../../lib/solo";
import type { Ctx } from "../../types";

export function TimerSheet({ ctx, courseDay, close }: { ctx: Pick<Ctx, "solo" | "view">; courseDay?: number; close?: () => void }) {
  const {solo, view} = ctx;
  const {active,history} = solo.journal;
  const [duration,setDuration] = useState(5);
  const [sessionId,setSessionId] = useState(active?.id);
  const [now,setNow] = useState(Date.now);
  useEffect(() => {
    if (!active || active.endsAt === null) return;
    const tick = window.setInterval(() => setNow(Date.now()),180);
    return () => clearInterval(tick);
  },[active]);
  if (solo.failed) return <p role="alert">ذخیرهٔ تمرین روی این دستگاه ممکن نشد. <button onClick={()=>void solo.sync()}>تلاش دوباره</button></p>;
  if (!solo.ready) return <p role="status">در حال بازیابی تمرین…</p>;
  const completed = !active && history.at(-1);
  if (completed && completed.id === sessionId) return <>
    <p>{faNumber.format(completed.minutes)} دقیقه تمرین در سابقهٔ این دستگاه ثبت شد.</p>
    {close ? <button className="primary-button" onClick={close}>بازگشت</button> : <form method="dialog"><button className="primary-button">بازگشت</button></form>}
  </>;
  if (!active) return <div className="timer-setup">
    <p>{view === "mind" ? "برای مطالعه یا تمرکز روی یک موضوع، زمان انتخاب کنید." : "زمان تمرین را انتخاب کنید."}</p>
    <div className="duration-options" role="group" aria-label="مدت تمرین">
      {durations.map(n => <button key={n} aria-pressed={duration === n} onClick={()=>setDuration(n)}>{faNumber.format(n)} دقیقه</button>)}
    </div>
    <button className="primary-button" onClick={()=>{
      const id = crypto.randomUUID(); setSessionId(id); setNow(Date.now());
      void solo.sync({kind:"start",minutes:duration,id,courseDay});
    }}>شروع تمرین</button>
  </div>;
  const left = remaining(active,now);
  const seconds = Math.ceil(left/1000);
  const paused = active.endsAt === null;
  const elapsed = (active.minutes*60-left/1000)%10;
  return <div className="timer-active">
    <div className="breath-orb" aria-hidden="true" style={view==="calm" && !matchMedia("(prefers-reduced-motion: reduce)").matches ?
      {transform:`scale(${1+(elapsed<4?elapsed/4:(10-elapsed)/6)*0.09})`} : undefined}>
      <Icon name={view==="mind"?"growth":"lotus"}/>
    </div>
    <bdi dir="ltr" className="timer-time" role="timer">{faTime.format(Math.floor(seconds/60))}:{faTime.format(seconds%60)}</bdi>
    <p className="breath-label">{paused?"تمرین متوقف است":view==="mind"?"زمان تمرکز":elapsed<4?"دم آرام":"بازدم آرام"}</p>
    <div className="timer-buttons">
      <button className="primary-button" onClick={()=>{setNow(Date.now());void solo.sync({kind:paused?"resume":"pause",id:active.id});}}>{paused?"ادامه":"مکث"}</button>
      <button className="secondary-button" onClick={()=>void solo.sync({kind:"reset",id:active.id})}>از نو</button>
    </div>
  </div>;
}
