import { useState } from "react";
import { AlarmTime } from "./AlarmTime";
import { Icon } from "../components/Icon";
import { Dialog } from "./Dialog";
import { goalPhoto, letters } from "./planner";
import type { Goal, Slot, Entry } from "./planner";
import { faNumber } from "../lib/preview";

export type Save=(entry:Entry|string)=>Promise<boolean>;
type Common={save:Save;close:()=>void};

export function SlotEditor({slot,index,future,day,save,close}: Common & {slot:Slot;index:number;future:boolean;day:string}) {
  const [title,setTitle]=useState(slot.title);
  const [minutes,setMinutes]=useState(String(slot.minutes));
  const [time,setTime]=useState(slot.time);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  return <Dialog label={"کار "+letters[index]} close={close}>
    <header className="task-heading"><div><h2>خدایا شکرت</h2><p>که کار <b>{letters[index]}</b> رو در {faNumber.format(Number(minutes)||0)} دقیقه انجام دادم</p></div><i className={index===0?"winner-w":"letter-tile"} style={{backgroundPositionX:index*20+"%"}}/></header>
    <form onSubmit={async e=>{
      e.preventDefault(); if(busy||!title.trim())return;
      const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
      setBusy(true);
      const ok=await save({...slot,title:title.trim(),minutes:Number(minutes),time,done:action==="toggle"?!slot.done:slot.done});
      if(ok)close();else {setFailed(true);setBusy(false)}
    }}>
      <div className="editor-box">
        <label><span className="editor-label"><Icon name="clock"/>مدت زمان انجام کار (دقیقه)</span><input type="number" dir="ltr" min="1" max="1440" step="1" required value={minutes} onChange={e=>setMinutes(e.target.value)}/></label>
        <label><span className="editor-label"><Icon name="pencil"/>کاری که انجام می‌دهم</span><input required maxLength={140} value={title} onChange={e=>setTitle(e.target.value)} placeholder="تمرین ورزشی صبحگاهی"/></label>
        <label><span className="editor-label"><Icon name="clock"/>زمان انجام (اختیاری)</span><AlarmTime label="زمان انجام کار" value={time} change={setTime} date={day} optional/></label>
        {failed&&<p role="alert">کار ذخیره نشد. فضای مرورگر را بررسی کنید و دوباره تلاش کنید.</p>}
        <button className="planner-primary" disabled={busy||!title.trim()} value="save">✓ ثبت</button>
      </div>
      <button className="planner-done" disabled={busy||future||!title.trim()} value="toggle">{slot.done?"لغو علامت انجام":"✓ انجام شد"}</button>
      <small>{future?"انجام کار را از روز انتخاب‌شده می‌توانید ثبت کنید.":"بعد از انجام کار، روی «انجام شد» بزنید."}</small>
    </form>
  </Dialog>;
}

export function GoalEditor({goal,save,close,day,marked,canMark}:Common & {goal:Goal;day:string;marked:boolean;canMark:boolean}) {
  const [title,setTitle]=useState(goal.title);
  const [target,setTarget]=useState(String(goal.target));
  const [image,setImage]=useState(goal.image);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  return <Dialog label="هدف ماهانه" close={close}>
    <h2>هدف ماهانه</h2>
    <form className="editor-box" onSubmit={async e=>{
      e.preventDefault();if(busy||!title.trim())return;
      setBusy(true);if(await save({...goal,title:title.trim(),target:Number(target),image}))close();else {setError("هدف ذخیره نشد. دوباره تلاش کنید.");setBusy(false)}
    }}>
      <label>عنوان هدف<input required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>تعداد روز در ماه<input type="number" dir="ltr" required min={1} max={31} value={target} onChange={e=>setTarget(e.target.value)}/></label>
      <label>عکس هدف (اختیاری)<input type="file" accept="image/*" disabled={busy} onChange={async e=>{
        const file=e.target.files?.[0];if(!file)return;setBusy(true);setError("");
        try{setImage(await goalPhoto(file))}catch{setError("عکس خوانده نشد. یک تصویر کوچک‌تر از ۱۰ مگابایت انتخاب کنید.")}finally{setBusy(false)}
      }}/></label>
      {image&&<img className="goal-thumb" src={image} alt="عکس هدف"/>}
      {error&&<p role="alert">{error}</p>}
      <button className="planner-primary" disabled={busy||!title.trim()}>ذخیرهٔ هدف</button>
    </form>
    {canMark&&<button className="planner-done" disabled={busy} onClick={async()=>{
      setBusy(true);const key="mark:"+goal.key+":"+day;if(await save(marked?key:{kind:"mark",key}))close();else {setError("انجام هدف ثبت نشد. دوباره تلاش کنید.");setBusy(false)}
    }}>{marked?"لغو ثبت این روز":"ثبت انجام در این روز"}</button>}
  </Dialog>;
}
