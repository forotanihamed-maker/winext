import { useState } from "react";
import { AlarmTime } from "./AlarmTime";
import { Icon } from "../components/Icon";
import { Dialog } from "./Dialog";
import { goalPhoto, letters } from "./planner";
import type { Slot, Entry } from "./planner";
import { faNumber } from "../lib/preview";

export type Save=(entry:Entry|string)=>Promise<boolean>;
type Common={save:Save;close:()=>void};

export function SlotEditor({slot,index,future,day,save,close}: Common & {slot:Slot;index:number;future:boolean;day:string}) {
  const [title,setTitle]=useState(slot.title);
  const [minutes,setMinutes]=useState(String(slot.minutes));
  const [time,setTime]=useState(slot.time);
  const [photo,setPhoto]=useState(slot.photo);
  const [photoError,setPhotoError]=useState("");
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  return <Dialog label={"کار "+letters[index]} close={close}>
    <header className="task-heading"><div><h2>خدایا شکرت</h2><p>که کار <b>{letters[index]}</b> رو در {faNumber.format(Number(minutes)||0)} دقیقه انجام دادم</p></div><i className={index===0?"winner-w":"letter-tile"} style={{backgroundPositionX:index*20+"%"}}/></header>
    <form onSubmit={async e=>{
      e.preventDefault(); if(busy||!title.trim())return;
      const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
      setBusy(true);
      const done = action === "toggle" && !future ? !slot.done : slot.done || (!future && !!photo && photo !== slot.photo);
      const ok=await save({...slot,title:title.trim(),minutes:Number(minutes),time,photo,done});
      if(ok)close();else {setFailed(true);setBusy(false)}
    }}>
      <div className="editor-box">
        <label><span className="editor-label"><Icon name="clock"/>مدت زمان انجام کار (دقیقه)</span><input type="number" dir="ltr" min="1" max="1440" step="1" required value={minutes} onChange={e=>setMinutes(e.target.value)}/></label>
        <label><span className="editor-label"><Icon name="pencil"/>کاری که انجام می‌دهم</span><input required maxLength={140} value={title} onChange={e=>setTitle(e.target.value)} placeholder="تمرین ورزشی صبحگاهی"/></label>
        <label><span className="editor-label"><Icon name="clock"/>زمان انجام (اختیاری)</span><AlarmTime label="زمان انجام کار" value={time} change={setTime} date={day} optional/></label>
        {!future && <label>عکس انجام کار (اختیاری)<input type="file" accept="image/*" disabled={busy} onChange={async e=>{
          const file=e.target.files?.[0]; if(!file)return;
          setBusy(true);setPhotoError("");
          try{setPhoto(await goalPhoto(file));}catch{setPhotoError("یک عکس خوانا تا ۱۰ مگابایت انتخاب کنید.");}finally{setBusy(false);}
        }}/></label>}
        {photo && <img className="goal-thumb" src={photo} alt="عکس انجام کار"/>}
        {photoError && <p role="alert">{photoError}</p>}
        {failed&&<p role="alert">کار ذخیره نشد. فضای مرورگر را بررسی کنید و دوباره تلاش کنید.</p>}
        <button className="planner-primary" disabled={busy||!title.trim()} value="save">✓ ثبت</button>
      </div>
      <button className="planner-done" disabled={busy||future||!title.trim()} value="toggle">{slot.done?"لغو علامت انجام":"✓ انجام شد"}</button>
      <small>{future?"انجام کار را از روز انتخاب‌شده می‌توانید ثبت کنید.":"بعد از انجام کار، روی «انجام شد» بزنید."}</small>
    </form>
  </Dialog>;
}
