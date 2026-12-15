import { useCallback, useEffect, useRef, useState } from "react";
import { OrganizationView } from "../views/OrganizationView";
import { PersonalChallenges } from "../progress/PersonalChallenges";
import { Icon } from "../components/Icon";
import { faNumber, href } from "../lib/preview";
import type { ViewProps } from "../types";
import { commit, dayKey, entries, letters, requestedDay } from "./planner";
import type { Entry, Reminder, Slot } from "./planner";
import { SlotEditor } from "./Editors";
import { Reminders } from "./Reminders";
import { Routines } from "./Routines";
import { MonthlyGoals } from "./MonthlyGoals";
import { WinnerAge } from "./WinnerAge";
import "./planner.css";

export function PersonalView({ctx}:ViewProps) {
  const routines=ctx.view==="routines";
  const [picked,setPicked]=useState(requestedDay);
  const [now,setNow]=useState(()=>new Date());
  const today=dayKey(now), day=picked??today;
  const [records,setRecords]=useState<Entry[]>([]);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState("");
  const [editor,setEditor]=useState<number|null>(null);
  const channel=useRef<BroadcastChannel|null>(null);
  const load=useCallback(async()=>{
    try{setRecords(await entries());setReady(true);setError("")}
    catch{setError("خواندن برنامه از حافظهٔ دستگاه ممکن نشد.")}
  },[]);
  useEffect(()=>{
    const refresh=()=>{setNow(new Date());void load()};
    const start=window.setTimeout(refresh,0);
    const timer=window.setInterval(()=>setNow(new Date()),15000);
    window.addEventListener("focus",refresh);
    const pop=()=>{setPicked(requestedDay());setEditor(null)};
    window.addEventListener("popstate",pop);
    if("BroadcastChannel" in window){
      channel.current=new BroadcastChannel("winext-personal");
      channel.current.onmessage=refresh;
    }
    return ()=>{clearTimeout(start);clearInterval(timer);window.removeEventListener("focus",refresh);window.removeEventListener("popstate",pop);channel.current?.close();channel.current=null};
  },[load]);
  async function save(entry:Entry|string){
    try{
      await commit(entry);await load();channel.current?.postMessage("refresh");return true;
    } catch {setError("ذخیره روی این دستگاه ممکن نشد. فضای مرورگر را بررسی کنید.");ctx.announce("ذخیره انجام نشد.");return false}
  }
  function selectDay(next:string|null){
    setPicked(next);setEditor(null);const url=new URL(location.href);
    if(next)url.searchParams.set("day",next);else url.searchParams.delete("day");
    history.replaceState(history.state,"",url);
  }
  function edit(next: number) {
    // An open editor belongs to the day on which it was opened, even across midnight.
    if (!picked) selectDay(day);
    setEditor(next);
  }
  function slotAt(index:number):Slot {
    const key="slot:"+day+":"+index;
    return records.find((r):r is Slot=>r.kind==="slot"&&r.key===key)??{kind:"slot",key,title:"",minutes:15,time:"",done:false};
  }
  return <main className={"planner-stage "+(routines?"routine-stage":"drawer-stage")} dir="rtl">
    {!routines && <div className="winner-underlay" aria-hidden="true" inert><OrganizationView ctx={ctx}/></div>}
    <article className={routines?"routine-page":"planner-drawer"}>
      <header className="planner-nav">
        {routines ? (
          <button type="button" className="icon-button square-button" aria-label="منو" aria-haspopup="dialog" onClick={()=>ctx.openSheet("menu")}><Icon name="menu"/></button>
        ) : (
          <a className="icon-button square-button" aria-label="بستن وینر و بازگشت به فعالیت‌ها" {...ctx.link(href("activities")+(picked?"&day="+picked:""))}><Icon name="close"/></a>
        )}
        <div><h1>{routines?"نظم شخصی":"Winext"}</h1>{routines&&<p>ساختن نسخهٔ بهتر خودت</p>}</div>
        {routines && <button className="icon-button square-button page-return" aria-label="بازگشت به صفحهٔ قبل" onClick={()=>ctx.back("activities")}><Icon name="right"/></button>}
      </header>
      {!routines && <WinnerAge today={today}/>}
      {error&&<p role="alert">{error} <button onClick={()=>void load()}>تلاش دوباره</button></p>}
      {!ready&&!error&&<p role="status">در حال خواندن برنامه…</p>}
      {ready && (routines?<Routines day={day} records={records} future={day>today} save={save}/>:<>
        <MonthlyGoals records={records} day={day} link={ctx.link}/>
        <section className="winner-section" aria-label="کارهای WINNER"><div className="winner-letters" dir="ltr">{letters.map((letter,i)=>{
          const task=slotAt(i);
          return <button key={i} className="letter-tile" data-complete={task.done} style={{backgroundPositionX:i*20+"%"}} aria-label={"کار "+letter+"، خانهٔ "+faNumber.format(i+1)+(task.title?"، "+task.title:"")+(task.done?"، انجام شده":"")} onClick={()=>edit(i)}>{task.title&&<small>{task.done?"✓":"•"}</small>}</button>;
        })}</div><h2>۶ کار در روز = وینر شدن</h2>
          {letters.some((_,i)=>slotAt(i).title)&&<ul className="planned-tasks">{letters.map((letter,i)=>{
            const task=slotAt(i);return task.title&&<li key={i}><button onClick={()=>edit(i)}><b>{letter}</b> {task.title} <small>{task.done?"✓ انجام شد":faNumber.format(task.minutes)+" دقیقه"}</small></button></li>;
          })}</ul>}
        </section>
        <PersonalChallenges date={day}/>
        <Reminders key={day} day={day} now={now} items={records.filter((r):r is Reminder=>r.kind==="reminder")} save={save}/>
      </>)}
    </article>
    {editor!==null&&<SlotEditor key={day+editor} slot={slotAt(editor)} day={day} index={editor} future={day>today} save={save} close={()=>setEditor(null)}/>}
  </main>;
}
