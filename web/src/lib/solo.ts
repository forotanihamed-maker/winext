export type Activity = "calm" | "mind";
export const dailyGoal = 5;
export const durations = [1, 5, 10] as const;
type Active = { id: string; minutes: number; remainingMs: number; endsAt: number | null; courseDay?: number };
type Completed = { id: string; minutes: number; finishedAt: number; day: string; courseDay?: number };
export type Journal = { active: Active | null; history: Completed[] };
export type Command =
  | { kind: "start"; id: string; minutes: number; courseDay?: number }
  | { kind: "pause" | "resume" | "reset"; id: string };
export const emptyJournal: Journal = { active: null, history: [] };
export const focusDays = 21;

export function nextFocusDay(journal: Journal) {
  if (journal.active?.courseDay) return journal.active.courseDay;
  const completed = new Set(journal.history.map(session => session.courseDay));
  for (let day = 1; day < focusDays; day++) if (!completed.has(day)) return day;
  return focusDays;
}

export function localDay(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
}

export function remaining(active: Active, now: number) {
  return active.endsAt === null ? active.remainingMs : Math.max(0, Math.min(active.remainingMs, active.endsAt - now));
}

export function transition(journal: Journal, now: number, command?: Command): Journal {
  const active = journal.active;
  if (active && active.endsAt !== null && active.endsAt <= now) {
    const record = {id:active.id, minutes:active.minutes, finishedAt:active.endsAt, day:localDay(new Date(active.endsAt)),
      ...(active.courseDay !== undefined && { courseDay:active.courseDay })};
    return {active:null, history:[...journal.history, record]};
  }
  if (!command) return journal;
  if (command.kind === "start") {
    if (active || !durations.some(n => n === command.minutes) || journal.history.some(s => s.id === command.id)) return journal;
    if (command.courseDay !== undefined && (!Number.isInteger(command.courseDay) || command.courseDay < 1 || command.courseDay > focusDays)) return journal;
    const remainingMs = command.minutes * 60000;
    return {...journal, active:{id:command.id, minutes:command.minutes, remainingMs, endsAt:now + remainingMs,
      ...(command.courseDay !== undefined && { courseDay:command.courseDay })}};
  }
  if (!active || active.id !== command.id) return journal;
  if (command.kind === "reset") return {...journal, active:null};
  if (command.kind === "pause" && active.endsAt !== null)
    return {...journal, active:{...active, remainingMs:remaining(active, now), endsAt:null}};
  if (command.kind === "resume" && active.endsAt === null)
    return {...journal, active:{...active, endsAt:now + active.remainingMs}};
  return journal;
}

export function summarize(journal: Journal, today: Date) {
  const days = new Set(journal.history.map(s => s.day));
  const key = localDay(today);
  const minutes = journal.history.reduce((sum, s) => sum + (s.day === key ? s.minutes : 0), 0);
  const date = new Date(today);
  if (!days.has(key)) date.setDate(date.getDate() - 1);
  let streak = 0;
  while (days.has(localDay(date))) { streak++; date.setDate(date.getDate() - 1); }
  date.setTime(today.getTime());
  date.setDate(date.getDate() - (date.getDay() + 1) % 7);
  const week = Array.from({length:7}, () => {
    const done = days.has(localDay(date));
    date.setDate(date.getDate() + 1);
    return done;
  });
  return {minutes, streak, week, percent: Math.min(100, Math.round(minutes / dailyGoal * 100))};
}
