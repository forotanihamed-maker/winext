import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { dayKey, entries, goalsFor, localDate, monthKey, shiftDay } from "../personal/planner";
import type { Entry } from "../personal/planner";
import cup from "../assets/profile/growth-cup.webp";

type DayImage = { dayLabel: string; dateLabel: string; photo?: string; stage: number };

function DayPreview({ image, close, en }: {image: DayImage; close:()=>void; en:boolean}) {
  const box=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{const el=box.current!;el.showModal();return ()=>el.close();},[]);
  return <dialog ref={box} className="growth-preview" aria-label={image.dayLabel}
    onCancel={e=>{e.preventDefault();close();}} onPointerDown={e=>{
      if(e.target!==e.currentTarget)return;
      const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
    }}>
    <header><span>{image.dayLabel} · <bdi>{image.dateLabel}</bdi></span>
      <button type="button" aria-label={en?"Close image":"بستن تصویر"} onClick={close}><Icon name="close"/></button></header>
    {image.photo ? <img alt={image.dayLabel} src={image.photo}/> : <span className="growth-stage-art" data-stage={image.stage} role="img" aria-label={image.dayLabel}/>}
  </dialog>;
}

export function GrowthPath({ en }: { en: boolean }) {
  const [records, setRecords] = useState<Entry[] | null>(null);
  const [today, setToday] = useState(() => dayKey(new Date()));
  const [failed, setFailed] = useState(false);
  const [preview,setPreview]=useState<DayImage|null>(null);
  const hold=useRef<{id:number; x:number; y:number; timer:number}|null>(null);
  const openedByHold=useRef(false);
  function cancelHold() { if (hold.current) clearTimeout(hold.current.timer); hold.current=null; }
  useEffect(()=>{
    window.addEventListener("pointerup",cancelHold); window.addEventListener("pointercancel",cancelHold);
    window.addEventListener("scroll",cancelHold,true);
    return ()=>{cancelHold();window.removeEventListener("pointerup",cancelHold);window.removeEventListener("pointercancel",cancelHold);window.removeEventListener("scroll",cancelHold,true);};
  },[]);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let request = 0;
    async function refresh() {
      const current = ++request;
      setToday(dayKey(new Date()));
      try {
        const saved = await entries();
        if (current === request) { setRecords(saved); setFailed(false); }
      } catch {
        if (current === request) setFailed(true);
      }
    }
    void refresh();
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("winext-personal") : null;
    channel?.addEventListener("message", refresh);
    window.addEventListener("focus", refresh);
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(() => setToday(dayKey(new Date())), midnight.getTime() - Date.now() + 50);
    return () => {
      request++;
      clearTimeout(timer);
      channel?.close();
      window.removeEventListener("focus", refresh);
    };
  }, [today]);

  if (failed) return <p role="alert">{en ? "Could not read the planner on this device." : "خواندن برنامهٔ این دستگاه ممکن نشد."}</p>;
  if (!records) return <p role="status">{en ? "Reading your planner…" : "در حال خواندن برنامه…"}</p>;

  const locale = en ? "en" : "fa-IR";
  const dateFormat = new Intl.DateTimeFormat(locale, { year: "numeric", month: "2-digit", day: "2-digit" });
  const marked = new Set(records.filter(entry => entry.kind === "mark").map(entry => entry.key));
  function focusDay(first: boolean) {
    const target = list.current?.querySelector<HTMLElement>(first ? "li:first-child summary" : "li:last-child summary");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return <section className="growth-week">
    <p className="growth-motto">{en ? "Every step brings you closer to your best self" : "هر قدم، یک قدم به نسخه بهتر خودت"}</p>
    <div className="growth-summit">
      <button type="button" className="growth-goal" onClick={() => focusDay(true)}>
        <img src={cup} alt=""/>
        <span><strong>{en ? "7 days of discipline" : "۷ روز متوالی دیسیپلین"}</strong>
          <small>{en ? "Build a stronger you!" : "ساختن نسخه قوی‌تر خودت!"}</small></span><Icon name="right"/>
      </button>
    </div>
    <ol className="growth-days" ref={list} aria-label={en ? "Your last seven days" : "هفت روز اخیر شما"}>
      {Array.from({ length: 7 }, (_, index) => {
        const day = shiftDay(today, -index);
        const goals = goalsFor(records, monthKey(day)).filter(goal => marked.has("mark:" + goal.key + ":" + day));
        const titles = goals.map(goal => goal.title);
        for (const entry of records) {
          if (entry.kind === "slot" && entry.done && entry.key.startsWith("slot:" + day + ":")) titles.push(entry.title);
          if (entry.kind === "routine" && entry.done && entry.key.startsWith("routine:" + day + ":"))
            titles.push(entry.key.endsWith(":morning") ? (en ? "Morning routine" : "روتین صبح") : (en ? "Night routine" : "روتین شب"));
        }
        const completedSlot=records.find(entry=>entry.kind==="slot" && entry.done && entry.photo && entry.key.startsWith("slot:"+day+":"));
        const photo = completedSlot?.kind==="slot" ? completedSlot.photo : goals.find(goal => goal.image)?.image;
        const done = titles.length > 0;
        const dayLabel = (en ? "Day " : "روز ") + (7 - index).toLocaleString(locale);
        const dateLabel = dateFormat.format(localDate(day));
        const image={dayLabel,dateLabel,photo,stage:done?6:index%6};
        return <li key={day} data-done={done}>
          <details className="growth-entry" data-award={done && !photo || undefined}>
            <summary onPointerDown={e=>{
              if (!e.isPrimary || e.button!==0) return;
              cancelHold(); openedByHold.current=false;
              hold.current={id:e.pointerId,x:e.clientX,y:e.clientY,timer:window.setTimeout(()=>{
                openedByHold.current=true;setPreview(image);cancelHold();
              },500)};
            }} onPointerMove={e=>{const p=hold.current;if(p&&p.id===e.pointerId&&Math.hypot(e.clientX-p.x,e.clientY-p.y)>9)cancelHold();}}
            onPointerLeave={cancelHold} onClick={e=>{if(openedByHold.current){openedByHold.current=false;e.preventDefault();}}}
            onContextMenu={e=>e.preventDefault()} aria-label={[dayLabel, dateLabel, done ? (en ? "Completed" : "انجام شده") : (en ? "No activity recorded" : "انجام کاری ثبت نشده")].join("، ")}>
              <span className="growth-marker">
                {photo ? <img src={photo} alt={en ? "Your activity photo" : "عکس فعالیت شما"}/> :
                  <span className="growth-stage-art" data-stage={done ? 6 : index % 6} aria-hidden="true"/>}
              </span>
              <span className="growth-date">
                <time dateTime={day} dir="ltr">{dateLabel}</time>
                <span className="growth-status"><b>{done && !photo ? (en ? "I did it!" : "من انجام دادم") : dayLabel}</b>
                  {done ? <Icon name="check"/> : <i aria-hidden="true"/>}</span>
              </span>
            </summary>
            <p dir="auto">{done ? titles.join(en ? ", " : "، ") : (en ? "No completion recorded" : "انجام کاری ثبت نشده")}</p>
            <button type="button" className="day-photo-link" onClick={()=>setPreview(image)}>{en?"View day image":"مشاهدهٔ تصویر روز"}</button>
          </details>
        </li>;
      })}
    </ol>
    <div className="growth-end"><button type="button" aria-label={en ? "Go to the first day of this week" : "رفتن به روز اول این مسیر"}
      onClick={() => focusDay(false)}/></div>
    {preview && <DayPreview image={preview} en={en} close={()=>setPreview(null)}/>}
  </section>;
}
