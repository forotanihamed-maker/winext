import { useCallback, useEffect, useState } from "react";
import { emptyJournal, transition } from "./solo";
import type { Activity, Command, Journal } from "./solo";

let dbPromise: Promise<IDBDatabase> | undefined;
function database() {
  if (!dbPromise) dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("winext-solo", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("journals");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  }).catch(error => { dbPromise = undefined; throw error; });
  return dbPromise;
}
async function update(activity: Activity, command?: Command) {
  const db = await database();
  return new Promise<{journal:Journal; changed:boolean}>((resolve, reject) => {
    // Concurrent tabs always modify the latest committed session.
    const tx = db.transaction("journals","readwrite");
    const store = tx.objectStore("journals");
    const read = store.get(activity);
    let journal = emptyJournal, changed = false;
    read.onsuccess = () => {
      const previous: Journal = read.result ?? emptyJournal;
      journal = transition(previous, Date.now(), command);
      changed = journal !== previous;
      if (changed) store.put(journal,activity);
    };
    tx.oncomplete = () => resolve({journal,changed});
    tx.onabort = () => reject(tx.error);
  });
}

export async function completedPractice(activity: Activity, day: string) {
  const { journal } = await update(activity);
  return journal.history.some(session => session.day === day);
}

export function useSolo(activity: Activity | null) {
  const [snapshots, setSnapshots] = useState<Partial<Record<Activity,{journal:Journal; today:Date}>>>({});
  const [failure,setFailure] = useState<Activity | null>(null);
  const sync = useCallback(async (command?:Command) => {
    if (!activity) return;
    try {
      const {journal,changed} = await update(activity,command);
      const today = new Date();
      setSnapshots(previous => ({...previous,[activity]:{journal,today}}));
      setFailure(null);
      if (changed) {
        try { localStorage.setItem("winext-solo-changed",crypto.randomUUID()); } catch { /* focus also refreshes */ }
      }
    } catch { setFailure(activity); }
  },[activity]);
  const current = activity ? snapshots[activity] : undefined;
  const journal = current?.journal ?? emptyJournal;
  useEffect(() => {
    if (!activity) return;
    const refresh = () => { if (!document.hidden) void sync(); };
    const storage = (e:StorageEvent) => { if (e.key==="winext-solo-changed") refresh(); };
    const initial = window.setTimeout(refresh,0);
    window.addEventListener("focus",refresh);
    window.addEventListener("storage",storage);
    document.addEventListener("visibilitychange",refresh);
    return () => {
      clearTimeout(initial);
      window.removeEventListener("focus",refresh);
      window.removeEventListener("storage",storage);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[activity,sync]);
  useEffect(() => {
    if (!current) return;
    const midnight = new Date(current.today);
    midnight.setHours(24,0,0,0);
    const next = Math.min(midnight.getTime(),journal.active?.endsAt ?? Infinity);
    const timer = window.setTimeout(() => void sync(), Math.max(0,next-Date.now()+10));
    return () => clearTimeout(timer);
  },[current,journal.active?.endsAt,sync]);
  return {journal, today:current?.today, ready:!!current, failed:!!activity && failure === activity, sync};
}
