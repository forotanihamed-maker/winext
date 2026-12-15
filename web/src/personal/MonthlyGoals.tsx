import { useRef, useState, type CSSProperties } from "react";
import { Icon } from "../components/Icon";
import type { Ctx } from "../types";
import { faNumber } from "../lib/preview";
import exercise from "../assets/planner/exercise.webp";
import book from "../assets/planner/book.webp";
import water from "../assets/planner/water.webp";
import { goalsFor, horizonGoals, monthKey, type Entry } from "./planner";

const tones = ["#bafa3f", "#20d5ff", "#eb69ff"];
const thumbnails = [exercise, book, water];

export function MonthlyGoals({ records, day, link }: {
  records: Entry[]; day: string; link: Ctx["link"];
}) {
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const touchY = useRef<number | null>(null);
  const weekly = horizonGoals(records,day).filter(goal=>goal.horizon==="week");
  const marks = new Map<string, number>();
  for (const entry of records) {
    if (entry.kind !== "mark") continue;
    const goalKey = entry.key.slice(5, -11);
    marks.set(goalKey, (marks.get(goalKey) ?? 0) + 1);
  }
  return <section className="goal-section" onTouchStart={e=>{touchY.current=e.touches.length===1 ? e.touches[0].clientY : null;}}
    onTouchCancel={()=>{touchY.current=null;}}
    onTouchEnd={e=>{
      if(touchY.current!==null && e.changedTouches[0]) {
        const distance=e.changedTouches[0].clientY-touchY.current;
        if (Math.abs(distance) > 45) {
          if (e.cancelable) e.preventDefault();
          setWeeklyOpen(distance < 0);
        }
      }
      touchY.current=null;
    }}>
    <header className="section-title"><h2><Icon name="target"/> اهداف ماهانه</h2><span/>
    </header>
    {goalsFor(records, monthKey(day)).map((goal, i) => {
      const count = marks.get(goal.key) ?? 0;
      const target = link("?"+new URLSearchParams({view:"goals",from:"winner",day,goal:goal.key}));
      return <a key={goal.key} className="goal-row" style={{ "--tone": tones[i % tones.length] } as CSSProperties} {...target}>
        {i<3 ? <img src={thumbnails[i]} alt=""/> : <Icon name="document"/>}
        <span dir="rtl"><b>{goal.title}</b><small>{faNumber.format(goal.target)} روز در ماه</small></span>
        <span className="goal-count"><b>{faNumber.format(count)}/{faNumber.format(goal.target)}</b><progress value={count} max={goal.target} aria-label={"پیشرفت " + goal.title}/></span>
      </a>;
    })}
    <button className="week-handle" type="button" aria-controls="winner-week" aria-expanded={weeklyOpen} onClick={()=>setWeeklyOpen(!weeklyOpen)}>
      <Icon name="right"/> اهداف هفتگی
    </button>
    <div id="winner-week" hidden={!weeklyOpen}>{weekly.map(g=><a key={g.key} className="goal-item"
      {...link("?"+new URLSearchParams({view:"goals",from:"winner",day,goal:g.key}))}><Icon name="document"/>{g.title}</a>)}
      {!weekly.length && <a className="goal-item" {...link("?"+new URLSearchParams({view:"goals",from:"winner",day})+"#weekly-goals")}><Icon name="pencil"/> نوشتن هدف این هفته</a>}
    </div>
  </section>;
}
