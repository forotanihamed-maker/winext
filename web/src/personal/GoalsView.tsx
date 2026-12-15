import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { AppHeader } from "../components/AppHeader";
import { Dock } from "../components/Dock";
import { Icon } from "../components/Icon";
import { faNumber } from "../lib/preview";
import type { ViewProps } from "../types";
import { Dialog } from "./Dialog";
import { commit, dayKey, entries, goalPhoto, goalsFor, horizonGoals, horizonLimit, monthKey, newGoal, requestedDay, saveHorizonGoal, weeklyPrefix, type Entry, type Horizon, type HorizonGoal } from "./planner";
import "./goals.css";

const categories = [
  ["fitness", "تناسب اندام"], ["finance", "موفقیت مالی"], ["education", "آموزش و مهارت"], ["travel", "سفر و ماجراجویی"],
  ["health", "سلامتی و تغذیه"], ["family", "خانواده و روابط"], ["career", "شغل و حرفه"], ["growth", "رشد فردی"],
] as const;
const images = import.meta.glob<string>("../assets/goals/*.webp", {eager:true, import:"default"});
const periods = {
  year: ["اهداف سالانه", "هدف‌های بزرگ خود را برای سال آینده انتخاب کنید.", ""],
  half: ["اهداف ۶ ماهه", "اهداف مهم خود را برای ۶ ماه آینده بنویسید.", "مثلاً: کاهش ۵ کیلو وزن، یادگیری زبان، افزایش درآمد و …"],
  month: ["اهداف ۱ ماهه", "اهداف کوتاه‌مدت خود را برای ماه آینده بنویسید.", "مثلاً: تکمیل دوره، انجام پروژه، شروع عادت جدید و …"],
  week: ["اهداف هفتگی", "برای همین هفته چه هدفی داری؟", "هدف این هفته‌ات را بنویس…"],
} as const;
const presetKey = (name: string) => "horizon:year:preset:" + name;
function fresh(horizon: Horizon, day: string): HorizonGoal {
  const prefix = horizon === "week" ? weeklyPrefix(day) : "horizon:" + horizon + ":";
  return {kind:"horizonGoal", horizon, key:horizon === "month" ? newGoal(monthKey(day)).key : prefix+crypto.randomUUID(), title:"", image:""};
}
const allowsPhoto = (period: Horizon) => period === "year" || period === "half";

function GoalForm({ goal, close, save, remove }: {goal:HorizonGoal; close:()=>void; save:(g:HorizonGoal)=>Promise<boolean>; remove?:()=>Promise<boolean>}) {
  const [title, setTitle] = useState(goal.title);
  const [photo, setPhoto] = useState(goal.image);
  const [target, setTarget] = useState(goal.target ?? 15);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <Dialog label={periods[goal.horizon][0]} close={close}><h2>{periods[goal.horizon][0]}</h2>
    <form className="editor-box" onSubmit={async e => {
      e.preventDefault(); if (!title.trim() || busy) return;
      setBusy(true);
      if (await save({...goal, title:title.trim(), image:photo, ...(goal.horizon === "month" ? {target} : {})})) close();
      else { setBusy(false); setError("هدف ذخیره نشد. ظرفیت این بخش و حافظهٔ دستگاه را بررسی کنید."); }
    }}>
      <label>عنوان هدف<input autoFocus required maxLength={140} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      {goal.horizon === "month" && <label>تعداد روز در ماه<input type="number" dir="ltr" required min={1} max={31} value={target || ""} onChange={e=>setTarget(Number(e.target.value))}/></label>}
      {allowsPhoto(goal.horizon) && <label>عکس هدف (اختیاری)<input type="file" accept="image/*" disabled={busy} onChange={async e=>{
        const file=e.target.files?.[0]; if (!file) return;
        setBusy(true); setError(""); try {setPhoto(await goalPhoto(file));} catch {setError("تصویر خوانده نشد. یک عکس تا ۱۰ مگابایت انتخاب کنید.");} finally {setBusy(false);}
      }}/></label>}
      {allowsPhoto(goal.horizon) && photo && <img className="goal-thumb" src={photo} alt="عکس هدف"/>}
      {error && <p role="alert">{error}</p>}
      <button className="planner-primary" disabled={busy || !title.trim()}>ذخیرهٔ هدف</button>
      {remove && <button type="button" disabled={busy} onClick={async()=>{setBusy(true);if(await remove()) close();else {setBusy(false);setError("حذف هدف انجام نشد.");}}}>حذف هدف</button>}
    </form></Dialog>;
}

export function GoalsView({ctx}:ViewProps) {
  const [records, setRecords] = useState<Entry[]>([]);
  const [edit, setEdit] = useState<HorizonGoal | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const channel = useRef<BroadcastChannel | null>(null);
  const [marking, setMarking] = useState(false);
  const selectedRow = useRef<HTMLButtonElement>(null);
  const params = new URLSearchParams(location.search);
  const fromWinner = params.get("from") === "winner";
  const [today,setToday] = useState(()=>dayKey(new Date()));
  const day = fromWinner ? requestedDay() ?? today : today;
  const goals = horizonGoals(records, day);
  const selected = fromWinner ? [...goalsFor(records,monthKey(day)), ...goals.filter(g=>g.horizon==="week")].find(g=>g.key === params.get("goal")) : undefined;
  const markKey = selected && "mark:" + selected.key + ":" + day;
  const marked = records.some(entry=>entry.key === markKey);
  function backToWinner() {
    if (history.state?.winnerGoal) history.back();
    else ctx.go("?view=personal&day=" + day, true);
  }
  useEffect(()=>{
    if (ready && location.hash === "#weekly-goals" && !selectedRow.current) document.getElementById("weekly-goals")?.scrollIntoView({block:"center"});
    if (ready && selectedRow.current) {
      selectedRow.current.focus({preventScroll:true});
      selectedRow.current.scrollIntoView({block:"center"});
    }
  },[ready,selected?.key]);
  async function markDay() {
    if (!markKey || marking || day > dayKey(new Date())) return;
    setMarking(true);
    try { await commit(marked ? markKey : {kind:"mark",key:markKey}); channel.current?.postMessage("refresh"); backToWinner(); }
    catch { setError("ثبت انجام این روز ممکن نشد. دوباره امتحان کنید."); setMarking(false); }
  }
  const refresh = useCallback(async () => {
    try {setRecords(await entries()); setToday(dayKey(new Date())); setReady(true);}
    catch {setError("خواندن اهداف این دستگاه ممکن نشد.");}
  }, []);
  useEffect(() => {
    const initial = setTimeout(refresh, 0);
    if (typeof BroadcastChannel === "function") {
      channel.current = new BroadcastChannel("winext-personal");
      channel.current.onmessage = refresh;
    }
    window.addEventListener("focus",refresh);
    return () => {clearTimeout(initial);channel.current?.close(); channel.current=null; window.removeEventListener("focus",refresh);};
  }, [refresh]);
  async function change(goal:HorizonGoal, remove = false) {
    try {
      if (remove) await commit(goal.key);
      else if (await saveHorizonGoal(goal) === "full") {setError("در هر بخش تا شش هدف می‌توانید انتخاب کنید.");return false;}
      setError(""); await refresh(); channel.current?.postMessage("refresh"); return true;
    } catch {setError("تغییر هدف روی دستگاه ذخیره نشد."); return false;}
  }
  return <main className="my-goals" dir="rtl">
    <AppHeader ctx={ctx} onMenuBack={fromWinner ? backToWinner : undefined}/>
    <header className="goals-hero"><h1>اهداف من</h1><p>موفقیت با برنامه‌ریزی شروع می‌شود</p>
      {!fromWinner && <button className="icon-button page-return" aria-label="بازگشت به صفحهٔ قبل" onClick={()=>ctx.back()}><Icon name="right"/></button>}
    </header>
    {(Object.keys(periods) as Horizon[]).map(horizon => {
      const [heading, description, example] = periods[horizon];
      const saved = goals.filter(g => g.horizon === horizon);
      const add = () => saved.length < horizonLimit ? setEdit(fresh(horizon,day)) : setError("در هر بخش تا شش هدف می‌توانید انتخاب کنید.");
      const rows = saved.filter(g=>!g.key.startsWith("horizon:year:preset:"));
      if (horizon === "month" && selected?.kind === "goal" && !rows.some(g=>g.key===selected.key)) {
        rows.unshift({...selected,kind:"horizonGoal",horizon});
      }
      return <section className="horizon-panel" key={horizon} id={horizon==="week"?"weekly-goals":undefined}>
        <header className="horizon-heading"><Icon name="calendar-check"/><div><h2>{heading}</h2><b>تا ۶ مورد</b><p>{description}</p></div>
          <button type="button" onClick={add} disabled={!ready} aria-label={"افزودن هدف به " + heading}><i>＋</i><span>افزودن هدف</span><Icon name="right"/></button></header>
        {horizon === "year" && <div className="annual-options">{categories.map(([id,title])=>{
          const key = presetKey(id), selected = saved.find(g=>g.key === key);
          return <button type="button" key={id} disabled={!ready} aria-pressed={!!selected} onClick={()=>void change(selected ?? {kind:"horizonGoal", key,horizon,title,image:""},!!selected)}>
            <img src={images["../assets/goals/"+id+".webp"]} alt=""/><i aria-hidden="true">{selected ? "✓" : ""}</i><span dir="rtl">{title}</span>
          </button>;
        })}</div>}
        {rows.map(g=><Fragment key={g.key}><button className="goal-item" type="button" ref={g.key===selected?.key ? selectedRow : undefined} aria-current={g.key===selected?.key || undefined} onClick={()=>setEdit(g)}>
          {allowsPhoto(horizon) && g.image ? <img src={g.image} alt=""/> : <Icon name="document"/>}<span>{g.title}</span></button>
        {g.key === selected?.key && <button className="planner-done goal-day-mark" type="button" disabled={!ready || marking || day>today} onClick={()=>void markDay()}>
          {marked ? "لغو ثبت این روز" : "ثبت انجام در این روز"}
        </button>}</Fragment>)}
        {horizon !== "year" && <button type="button" className="goal-writing" onClick={add} disabled={!ready} aria-label={"نوشتن هدف در " + heading}>
          <Icon name="document"/><span>{example}</span><small>{faNumber.format(saved.length)}/۶</small>
        </button>}
      </section>;
    })}
    {error && <p role="alert">{error}</p>}
    <Dock link={ctx.link} view="goals"/>
    {edit && <GoalForm goal={edit} close={()=>setEdit(null)} save={change} remove={goals.some(g=>g.key===edit.key)?()=>change(edit,true):undefined}/>}
  </main>;
}
