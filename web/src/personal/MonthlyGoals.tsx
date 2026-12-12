import type { CSSProperties } from "react";
import { Icon } from "../components/Icon";
import { faNumber } from "../lib/preview";
import exercise from "../assets/planner/exercise.webp";
import book from "../assets/planner/book.webp";
import water from "../assets/planner/water.webp";
import { goalsFor, monthKey, type Entry, type Goal } from "./planner";

const tones = ["#bafa3f", "#20d5ff", "#eb69ff"];
const thumbnails = [exercise, book, water];

export function MonthlyGoals({ records, day, edit }: {
  records: Entry[]; day: string; edit: (goal: Goal) => void;
}) {
  const marks = new Map<string, number>();
  for (const entry of records) {
    if (entry.kind !== "mark") continue;
    const goalKey = entry.key.slice(5, -11);
    marks.set(goalKey, (marks.get(goalKey) ?? 0) + 1);
  }
  return <section className="goal-section">
    <header className="section-title"><h2><Icon name="target"/> اهداف ماهانه</h2><span/>
    </header>
    {goalsFor(records, monthKey(day)).map((goal, i) => {
      const count = marks.get(goal.key) ?? 0;
      return <button type="button" key={goal.key} className="goal-row" style={{ "--tone": tones[i % tones.length] } as CSSProperties} onClick={() => edit(goal)}>
        <img src={goal.image || thumbnails[i % thumbnails.length]} alt=""/>
        <span dir="rtl"><b>{goal.title}</b><small>{faNumber.format(goal.target)} روز در ماه</small></span>
        <span className="goal-count"><b>{faNumber.format(count)}/{faNumber.format(goal.target)}</b><progress value={count} max={goal.target} aria-label={"پیشرفت " + goal.title}/></span>
      </button>;
    })}
  </section>;
}
