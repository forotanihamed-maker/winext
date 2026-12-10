import { jalaliDate } from "../account/calendar";

export const letters = "WINNER".split("");
export type Slot = {kind:"slot"; key:string; title:string; minutes:number; time:string; done:boolean};
export type Goal = {kind:"goal"; key:string; title:string; target:number; image:string};
export type Routine = {kind:"routine"; key:string; text:string; done:boolean};
export type SleepTime = {kind:"sleepTime"; key:string; time:string};
export type Reminder = {kind:"reminder"; key:string; title:string; due:string; done:boolean};
export type Mark = {kind:"mark"; key:string};
export type Entry = Slot | Goal | Routine | SleepTime | Reminder | Mark;
export const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
export function dayKey(date:Date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
export function localDate(day:string) { return new Date(day+"T12:00:00"); }
export function shiftDay(day:string, by:number) {
  const d=localDate(day); d.setDate(d.getDate()+by); return dayKey(d);
}
export function monthKey(day:string) { return jalaliDate(new Date(day+"T12:00:00Z")).slice(0,7); }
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
    if(typeof value==="string") table.delete(value); else table.put(value);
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
