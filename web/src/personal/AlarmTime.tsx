import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { digits } from "../account/calendar";
import { faNumber, faTime } from "../lib/preview";
import { timePattern } from "./planner";
import "./alarm.css";

const two = (n: number) => String(n).padStart(2, "0");

function Wheel({ label, count, value, change }: {label:string; count:number; value:number; change:(n:number)=>void}) {
  const box = useRef<HTMLDivElement>(null);
  const recenter = useRef(0);
  const itemHeight = (el: HTMLElement) => el.firstElementChild!.getBoundingClientRect().height;
  const scrollTo = useCallback((n:number) => {
    const el = box.current;
    if (el) el.scrollTop = (count + n) * itemHeight(el);
  }, [count]);
  useLayoutEffect(() => {
    const el = box.current!;
    const place = () => scrollTo(Number(el.getAttribute("aria-valuenow")));
    place();
    const observer = new ResizeObserver(place); observer.observe(el);
    return () => { observer.disconnect(); clearTimeout(recenter.current); };
  }, [scrollTo]);
  return <div className="alarm-column"><span>{label}</span>
    <div ref={box} className="alarm-wheel" role="spinbutton" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={count-1} aria-valuenow={value} aria-valuetext={faTime.format(value)}
      onScroll={e=>{
        const el=e.currentTarget, row=itemHeight(el), index=Math.round(el.scrollTop / row), next=index % count;
        change(next);
        clearTimeout(recenter.current);
        recenter.current=window.setTimeout(()=>{if(index < count || index >= 2*count) scrollTo(next);},140);
      }}
      onKeyDown={e=>{
        const offset: Record<string,number>={ArrowDown:1,ArrowUp:-1,PageDown:5,PageUp:-5};
        if (!(e.key in offset) && e.key!=="Home" && e.key!=="End") return;
        e.preventDefault();
        const n=e.key==="Home"?0:e.key==="End"?count-1:(value+offset[e.key]+count)%count;
        change(n); scrollTo(n);
      }}>
      {Array.from({length:3*count},(_,i)=><div key={i} aria-hidden="true" data-selected={i%count===value||undefined} onClick={()=>{change(i%count);scrollTo(i%count);}}>{faTime.format(i%count)}</div>)}
    </div></div>;
}

function remaining(hour:number, minute:number, date:string|undefined, now:Date) {
  const next = date ? new Date(date+"T00:00:00") : new Date(now);
  next.setHours(hour,minute,0,0);
  if (!date && next <= now) next.setDate(next.getDate()+1);
  const minutes = Math.ceil((next.getTime()-now.getTime()) / 60000);
  if (minutes < 0) return "زمان انتخاب‌شده گذشته است";
  if (!minutes) return "اکنون";
  const parts=[Math.floor(minutes/1440) && faNumber.format(Math.floor(minutes/1440))+" روز",
    Math.floor(minutes%1440/60) && faNumber.format(Math.floor(minutes%1440/60))+" ساعت",
    minutes%60 && faNumber.format(minutes%60)+" دقیقه"].filter(Boolean);
  return "هشدار تا " + parts.join(" و ") + " دیگر";
}

function AlarmPicker({value, date, close, confirm, optional}:{value:string;date?:string;close:()=>void;confirm:(s:string)=>void;optional?:boolean}) {
  const [now,setNow]=useState(()=>new Date());
  const initial=timePattern.test(value) ? value : two(now.getHours())+":"+two(now.getMinutes());
  const [hour,setHour]=useState(Number(initial.slice(0,2)));
  const [minute,setMinute]=useState(Number(initial.slice(3)));
  const [more,setMore]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{const t=window.setInterval(()=>setNow(new Date()),15000);return ()=>clearInterval(t);},[]);
  const complete=(s:string)=>{confirm(s);close();};
  return createPortal(<dialog ref={dialog} dir="rtl" className="alarm-picker" aria-label="ویرایش هشدار"
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.currentTarget!==e.target)return;const r=e.currentTarget.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)close();}}>
    <h2>ویرایش هشدار</h2><p>{remaining(hour,minute,date,now)}</p>
    {more ? <div className="alarm-precise"><label>زمان دقیق<input dir="ltr" type="time" value={two(hour)+":"+two(minute)} onChange={e=>{
      const t=digits(e.target.value);if(timePattern.test(t)){setHour(Number(t.slice(0,2)));setMinute(Number(t.slice(3)));}
    }}/></label>{optional && <button type="button" onClick={()=>complete("")}>پاک کردن ساعت</button>}</div> :
      <div className="alarm-wheels" dir="ltr"><Wheel label="ساعت" count={24} value={hour} change={setHour}/><Wheel label="دقیقه" count={60} value={minute} change={setMinute}/></div>}
    <div className="alarm-actions" dir="ltr"><button type="button" onClick={()=>complete(two(hour)+":"+two(minute))}>انجام شد</button>
      <button type="button" aria-expanded={more} onClick={()=>setMore(!more)}>{more?"انتخاب با چرخ":"تنظیمات بیشتر"}</button></div>
  </dialog>,document.body);
}

export function AlarmTime({label,value,change,date,optional}:{label:string;value:string;change:(s:string)=>void;date?:string;optional?:boolean}) {
  const [open,setOpen]=useState(false);
  return <><button type="button" className="alarm-field" aria-label={label} aria-haspopup="dialog" dir="ltr" onClick={()=>setOpen(true)}>
    {timePattern.test(value)?value.split(":").map(n=>faTime.format(Number(n))).join(":"):"––:––"}
  </button>{open && <AlarmPicker value={value} date={date} optional={optional} confirm={change} close={()=>setOpen(false)}/>}</>;
}
