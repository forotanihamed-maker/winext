import { useCallback, useEffect, useRef, useState } from "react";
import { OrganizationView } from "../views/OrganizationView";
import { Icon } from "../components/Icon";
import { faNumber, href } from "../lib/preview";
import type { ViewProps } from "../types";
import { commit, dayKey, entries, goalsFor, letters, localDate, monthKey, shiftDay } from "./planner";
import type { Entry, Goal, Reminder, Slot } from "./planner";
import { GoalEditor, SlotEditor } from "./Editors";
import { Reminders } from "./Reminders";
import { Routines } from "./Routines";
import { jalaliDate } from "../account/calendar";
import exerciseIcon from "../assets/planner/exercise.webp";
import bookIcon from "../assets/planner/book.webp";
import waterIcon from "../assets/planner/water.webp";
import "./planner.css";

type Editor = {kind:"slot";index:number} | {kind:"goal";goal:Goal;existing:boolean};
const accents=["#bafa3f","#20d5ff","#eb69ff"];
const icons=[exerciseIcon,bookIcon,waterIcon];

function requestedDay(){
  const raw=new URLSearchParams(location.search).get("day");
  return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && dayKey(localDate(raw))===raw ? raw : null;
}

export function PersonalView({ctx}:ViewProps) {
  const routines=ctx.view==="routines";
  const [picked,setPicked]=useState(requestedDay);
  const [now,setNow]=useState(()=>new Date());
  const today=dayKey(now), day=picked??today, month=monthKey(day);
  const [records,setRecords]=useState<Entry[]>([]);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState("");
  const [editor,setEditor]=useState<Editor|null>(null);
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
  function edit(next: Editor) {
    // An open editor belongs to the day on which it was opened, even across midnight.
    if (!picked) selectDay(day);
    setEditor(next);
  }
  const route=href(routines?"personal":"routines")+(picked?"&day="+picked:"");
  const goals=goalsFor(records,month);
  function slotAt(index:number):Slot {
    const key="slot:"+day+":"+index;
    return records.find((r):r is Slot=>r.kind==="slot"&&r.key===key)??{kind:"slot",key,title:"",minutes:15,time:"",done:false};
  }
  const date=localDate(day);
  const dayName=date.toLocaleDateString("fa-IR",{weekday:"long"});
  return <main className={"planner-stage "+(routines?"routine-stage":"drawer-stage")} dir="rtl">
    {!routines && <div className="winner-underlay" aria-hidden="true" inert><OrganizationView ctx={ctx}/></div>}
    <article className={routines?"routine-page":"planner-drawer"}>
      <header className="planner-nav">
        {routines ? (
          <button type="button" className="icon-button square-button" aria-label="منو" aria-haspopup="dialog" onClick={()=>ctx.openSheet("menu")}><Icon name="menu"/></button>
        ) : (
          <a className="icon-button square-button" aria-label="بستن وینر و بازگشت به فعالیت‌ها" {...ctx.link(href("activities")+(picked?"&day="+picked:""))}><Icon name="close"/></a>
        )}
        <div><h1>{routines?"نظم شخصی":"وینر"}</h1>{routines&&<p>ساختن نسخهٔ بهتر خودت</p>}</div>
        <a className="planner-switch" {...ctx.link(route)}>{routines?"اهداف و کارها":"روتین و خواب"}</a>
      </header>
      <div className="planner-date">
        <Icon name="user"/><div><strong>{faNumber.format(Number(jalaliDate(new Date(day+"T12:00:00Z")).slice(-2)))}</strong><span>{dayName}<br/>{date.toLocaleDateString("fa-IR",{month:"long",year:"numeric"})}</span></div>
        <nav aria-label="روز برنامه"><button className="icon-button" aria-label="روز قبل" onClick={()=>selectDay(shiftDay(day,-1))}><Icon name="left"/></button><button onClick={()=>selectDay(null)}>امروز</button><button className="icon-button" aria-label="روز بعد" onClick={()=>selectDay(shiftDay(day,1))}><Icon name="right"/></button></nav>
      </div>
      {error&&<p role="alert">{error} <button onClick={()=>void load()}>تلاش دوباره</button></p>}
      {!ready&&!error&&<p role="status">در حال خواندن برنامه…</p>}
      {ready && (routines?<Routines day={day} records={records} future={day>today} save={save}/>:<>
        <section className="goal-section"><header className="section-title"><h2><Icon name="target"/> اهداف ماهانه</h2><span/><button className="icon-button" aria-label="افزودن هدف ماهانه" onClick={()=>edit({kind:"goal",existing:false,goal:{kind:"goal",key:"goal:"+month+":"+crypto.randomUUID(),title:"",image:"",target:15}})}><Icon name="plus"/></button></header>
          {goals.map((goal,i)=>{
            const count=records.filter(r=>r.kind==="mark"&&r.key.startsWith("mark:"+goal.key+":")).length;
            return <button key={goal.key} className="goal-row" style={{"--tone":accents[i%3]} as React.CSSProperties} onClick={()=>edit({kind:"goal",goal,existing:true})}>
              <img src={goal.image||icons[i%3]} alt=""/><span dir="rtl"><b>{goal.title}</b><small>{faNumber.format(goal.target)} روز در ماه</small></span>
              <span className="goal-count"><b>{faNumber.format(count)}/{faNumber.format(goal.target)}</b><progress value={count} max={goal.target} aria-label={"پیشرفت "+goal.title}/></span>
            </button>;
          })}
        </section>
        <section className="winner-section" aria-label="کارهای WINNER"><div className="winner-letters" dir="ltr">{letters.map((letter,i)=>{
          const task=slotAt(i);
          return <button key={i} className="letter-tile" style={{backgroundPositionX:i*20+"%"}} aria-label={"کار "+letter+"، خانهٔ "+faNumber.format(i+1)+(task.title?"، "+task.title:"")} onClick={()=>edit({kind:"slot",index:i})}>{task.title&&<small>{task.done?"✓":"•"}</small>}</button>;
        })}</div><h2>۶ کار در روز = وینر شدن</h2>
          {letters.some((_,i)=>slotAt(i).title)&&<ul className="planned-tasks">{letters.map((letter,i)=>{
            const task=slotAt(i);return task.title&&<li key={i}><button onClick={()=>edit({kind:"slot",index:i})}><b>{letter}</b> {task.title} <small>{task.done?"✓ انجام شد":faNumber.format(task.minutes)+" دقیقه"}</small></button></li>;
          })}</ul>}
        </section>
        <Reminders key={day} day={day} now={now} items={records.filter((r):r is Reminder=>r.kind==="reminder")} save={save}/>
      </>)}
    </article>
    {editor?.kind==="slot"&&<SlotEditor key={day+editor.index} slot={slotAt(editor.index)} index={editor.index} future={day>today} save={save} close={()=>setEditor(null)}/>}
    {editor?.kind==="goal"&&<GoalEditor key={editor.goal.key} goal={editor.goal} day={day} canMark={editor.existing&&day<=today} marked={records.some(r=>r.key==="mark:"+editor.goal.key+":"+day)} save={save} close={()=>setEditor(null)}/>}
  </main>;
}
