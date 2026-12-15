import { jalaliDate } from "../account/calendar";

export const letters = "WINNER".split("");
export type Slot = {kind:"slot"; key:string; title:string; minutes:number; time:string; done:boolean; photo?:string};
export type Goal = {kind:"goal"; key:string; title:string; target:number; image:string};
export type Routine = {kind:"routine"; key:string; text:string; done:boolean};
export type SleepTime = {kind:"sleepTime"; key:string; time:string};
export type Reminder = {kind:"reminder"; key:string; title:string; due:string; done:boolean};
export type Mark = {kind:"mark"; key:string};
export type Horizon = "year" | "half" | "month" | "week";
export type HorizonGoal = {kind:"horizonGoal"; key:string; horizon:Horizon; title:string; image:string; target?:number};
export type Entry = Slot | Goal | Routine | SleepTime | Reminder | Mark | HorizonGoal;
export const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
export function dayKey(date:Date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
export function localDate(day:string) { return new Date(day+"T12:00:00"); }
export function requestedDay() {
  const raw = new URLSearchParams(location.search).get("day");
  return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && dayKey(localDate(raw)) === raw ? raw : null;
}
export function shiftDay(day:string, by:number) {
  const d=localDate(day); d.setDate(d.getDate()+by); return dayKey(d);
}
export function monthKey(day:string) { return jalaliDate(new Date(day+"T12:00:00Z")).slice(0,7); }
export function weeklyPrefix(day:string) {
  const saturday = shiftDay(day, -(localDate(day).getDay() + 1) % 7);
  return "horizon:week:" + saturday + ":";
}
export function sleepMinutes(bed:string,wake:string) {
  const minutes=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3));
  return (minutes(wake)-minutes(bed)+1440)%1440;
}
export function newGoal(month: string): Goal {
  return { kind: "goal", key: "goal:" + month + ":" + crypto.randomUUID(), title: "", image: "", target: 15 };
}
export function goalsFor(records: Entry[], month:string):Goal[] {
  const prefix="goal:"+month+":";
  const goals=["ورزش روزانه","مطالعه","نوشیدن آب"].map((title,i):Goal=>({
    kind:"goal",key:prefix+i,title,target:[30,20,25][i],image:""
  }));
  for (const goal of records) if(goal.kind==="goal" && goal.key.startsWith(prefix)){
    const index=goals.findIndex(g=>g.key===goal.key);
    if(index>=0) goals[index]=goal; else goals.push(goal);
  }
  return goals;
}

let connection:Promise<IDBDatabase> | undefined;
function database() {
  if(!connection) connection=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open("winext-personal",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("entries",{keyPath:"key"});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  }).catch(error=>{connection=undefined;throw error});
  return connection;
}
export async function entries():Promise<Entry[]> {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const req=db.transaction("entries").objectStore("entries").getAll();
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
export async function commit(value:Entry | string) {
  const db=await database();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction("entries","readwrite");
    const table=tx.objectStore("entries");
    if (typeof value === "string") {
      table.delete(value);
      if (value.startsWith("goal:") || value.startsWith("horizon:week:")) {
        const marks = "mark:" + value + ":";
        table.delete(IDBKeyRange.bound(marks, marks + "\uffff"));
      }
    } else table.put(value);
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error);
  });
}
export async function goalPhoto(file:File) {
  if(!file.type.startsWith("image/") || file.size>10*1024*1024) throw Error("عکسی با حجم کمتر از ۱۰ مگابایت انتخاب کنید.");
  const url=URL.createObjectURL(file);
  try {
    const img=new Image(); img.src=url; await img.decode();
    const scale=Math.min(1,640/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext("2d"); if(!ctx) throw Error();
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/jpeg",.8);
  } finally { URL.revokeObjectURL(url); }
}

export const horizonLimit = 6;
const monthlyPrefix = (day: string) => "goal:" + monthKey(day) + ":";
const isCustomMonthly = (key: string, prefix: string) => key.startsWith(prefix) && !["0","1","2"].includes(key.slice(prefix.length));
export function horizonGoals(rows: Entry[], day: string) {
  const goals: HorizonGoal[] = [];
  const prefix = monthlyPrefix(day);
  for (const row of rows) {
    if (row.kind === "horizonGoal" && (row.horizon !== "week" || row.key.startsWith(weeklyPrefix(day)))) goals.push(row);
    else if (row.kind === "goal" && isCustomMonthly(row.key, prefix))
      goals.push({kind:"horizonGoal", horizon:"month", key:row.key, title:row.title, image:row.image, target:row.target});
  }
  return goals;
}

export async function saveHorizonGoal(goal: HorizonGoal) {
  const db = await database();
  const monthly = goal.horizon === "month";
  const prefix = monthly || goal.horizon === "week" ? goal.key.slice(0, goal.key.lastIndexOf(":") + 1) : "horizon:" + goal.horizon + ":";
  // A monthly goal shares its record with WINNER. Count and write under the same lock across tabs.
  return new Promise<"saved" | "full">((resolve, reject) => {
    const tx = db.transaction("entries", "readwrite");
    const table = tx.objectStore("entries");
    let result: "saved" | "full" = "saved";
    const keys = table.getAllKeys(IDBKeyRange.bound(prefix, prefix + "\uffff"));
    keys.onsuccess = () => {
      const current = keys.result.filter(key => !monthly || isCustomMonthly(String(key), prefix));
      const countsTowardLimit = !monthly || isCustomMonthly(goal.key, prefix);
      if (countsTowardLimit && current.length >= horizonLimit && !current.includes(goal.key)) { result = "full"; return; }
      if (!monthly) { table.put(goal); return; }
      const existing = table.get(goal.key);
      existing.onsuccess = () => table.put({kind:"goal", key:goal.key, title:goal.title,
        image:goal.image, target:goal.target ?? (existing.result as Goal | undefined)?.target ?? 15} satisfies Goal);
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error);
  });
}
