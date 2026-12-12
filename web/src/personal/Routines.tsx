import { AlarmTime } from "./AlarmTime";
import { Icon } from "../components/Icon";
import { useRef, useState } from "react";
import { faNumber } from "../lib/preview";
import { localDate, sleepMinutes } from "./planner";
import heart from "../assets/planner/heart.webp";
import type { Entry, Routine, SleepTime } from "./planner";
import type { Save } from "./Editors";

function RoutineCard({morning,value,future,save}:{morning:boolean;value:Routine;future:boolean;save:Save}) {
  const [text,setText]=useState(value.text);
  const input=useRef<HTMLTextAreaElement>(null);
  const title=morning?"روتین صبح":"روتین شب";
  return <section className={"routine-card "+(morning?"morning":"night")}>
    <h2><Icon name={morning ? "sun" : "moon"} className="routine-symbol"/>{title}<button type="button" className="icon-button edit-routine" aria-label={"ویرایش "+title} onClick={()=>input.current?.focus()}><Icon name="pencil"/></button></h2>
    <p>{morning?"انرژی، تمرکز، شروع عالی":"آرامش، بازگشت، فردا بهتر"}</p>
    <textarea ref={input} aria-label={title} value={text} onChange={e=>setText(e.target.value)} maxLength={1500} placeholder={title+" خود را اینجا بنویسید…"}/>
    <div className="routine-actions">
      {text!==value.text&&<button onClick={()=>void save(text.trim()?{...value,text:text.trim(),done:false}:value.key)}>ذخیرهٔ روتین</button>}
      {value.text&&text===value.text&&<button disabled={future} aria-pressed={value.done} onClick={()=>void save({...value,done:!value.done})}>{value.done?"✓ انجام شد":"انجام دادم"}</button>}
    </div>
  </section>;
}
export function Routines({records,day,future,save}:{records:Entry[];day:string;future:boolean;save:Save}) {
  function timeFor(period:"bed"|"wake"):SleepTime {
    const key="sleep:"+day+":"+period;
    return records.find((r):r is SleepTime=>r.kind==="sleepTime" && r.key===key) ??
      {kind:"sleepTime",key,time:period==="bed"?"23:30":"06:30"};
  }
  const bed=timeFor("bed"), wake=timeFor("wake");
  const minutes=sleepMinutes(bed.time,wake.time);
  return <>
    <div className="routine-pair">{[true,false].map(morning=>{
      const key="routine:"+day+(morning?":morning":":night");
      const value=records.find((r):r is Routine=>r.kind==="routine"&&r.key===key)??{kind:"routine" as const,key,text:"",done:false};
      return <RoutineCard key={key+value.text} morning={morning} value={value} future={future} save={save}/>;
    })}
      <div className="routine-heart">
        <time dateTime={day}>{localDate(day).toLocaleDateString("fa-IR", { day: "numeric", month: "long", year: "numeric" })}</time>
        <img src={heart} alt="" />
      </div>
    </div>
    <section className="sleep-box">
      <header><span aria-hidden="true"><Icon name="moon"/></span><div><h2>تنظیم خواب</h2><p>زمان خواب و بیداری خود را تنظیم کنید</p></div></header>
      <div className="sleep-times">
        <label><Icon name="sun"/><span>زمان بیداری</span><AlarmTime label="زمان بیداری" value={wake.time} change={time=>void save({...wake,time})}/></label>
        <div className="sleep-summary"><div className="moon-dial"/><small>مدت خواب شما</small><strong>{faNumber.format(Math.floor(minutes/60))} ساعت و {faNumber.format(minutes%60)} دقیقه</strong></div>
        <label><Icon name="moon"/><span>زمان خواب</span><AlarmTime label="زمان خواب" value={bed.time} change={time=>void save({...bed,time})}/></label>
      </div>
      <div className="sleep-spectrum" aria-hidden="true"></div>
      <div className="sleep-notes"><span><Icon name="clock"/>محدودهٔ پیشنهادی<br/>۷ تا ۸ ساعت</span><span><Icon name="lotus"/>کیفیت خواب<br/>بهتر شدن تمرکز</span><span><Icon name="growth"/>زمان بیداری<br/>ذهن شاداب‌تر</span></div>
    </section>
    <p className="routine-footer">هر قدم کوچک، یک پیشرفت بزرگ است</p>
  </>;
}
