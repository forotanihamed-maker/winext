import { AlarmTime } from "./AlarmTime";
import { Icon } from "../components/Icon";
import { useState } from "react";
import type { Save } from "./Editors";
import type { Reminder } from "./planner";
import { isoCalendarDate, jalaliDate } from "../account/calendar";

export function Reminders({items,day,now,save}:{items:Reminder[];day:string;now:Date;save:Save}) {
  const [title,setTitle]=useState("");
  const [date,setDate]=useState(jalaliDate(new Date(day+"T12:00:00Z")));
  const [time,setTime]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  return <section className="reminder-box">
    <header><span aria-hidden="true"><Icon name="bell"/></span><div><h2>یادآوری مناسبت‌ها</h2><p>مناسبت خود را ثبت کنید تا اینجا به شما یادآوری شود.</p></div></header>
    <form onSubmit={async e=>{
      e.preventDefault();const valid=isoCalendarDate(date);
      if(!valid){setError("تاریخ شمسی معتبر وارد کنید.");return}
      if(!time){setError("ساعت مناسبت را انتخاب کنید.");return}
      if(!title.trim()||busy)return;
      setBusy(true);setError("");const ok=await save({kind:"reminder",key:"reminder:"+crypto.randomUUID(),title:title.trim(),due:valid+"T"+time,done:false});
      if(ok){setTitle("");setTime("")}setBusy(false);
    }}>
      <input aria-label="نام مناسبت" placeholder="نام مناسبت را وارد کنید" maxLength={140} required value={title} onChange={e=>setTitle(e.target.value)}/>
      <div className="reminder-fields"><label>تاریخ شمسی<input aria-label="تاریخ شمسی" dir="ltr" required value={date} onChange={e=>setDate(e.target.value)}/></label>
        <label>ساعت<AlarmTime label="ساعت مناسبت" value={time} change={setTime} date={isoCalendarDate(date) ?? undefined}/></label></div>
      {error&&<p role="alert">{error}</p>}
      <button className="planner-primary" disabled={busy}>＋ افزودن یادآوری</button>
    </form>
    {items.length>0&&<ul className="reminder-items">{items.slice().sort((a,b)=>a.due.localeCompare(b.due)).map(item=><li key={item.key}>
      <div><strong>{item.title}</strong><small>{new Date(item.due).toLocaleString("fa-IR",{dateStyle:"medium",timeStyle:"short"})}</small></div>
      {new Date(item.due)<=now&&!item.done&&<b role="status">موعد رسیده</b>}
      <button aria-pressed={item.done} onClick={()=>void save({...item,done:!item.done})}>{item.done?"✓ دیده شد":"دیده شد"}</button>
      <button aria-label={"حذف یادآوری "+item.title} onClick={()=>void save(item.key)}>حذف</button>
    </li>)}</ul>}
  </section>;
}
