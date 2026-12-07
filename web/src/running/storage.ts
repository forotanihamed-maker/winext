import { step } from "./run";
import type { Command, Run, RunRecord } from "./run";

let connection: Promise<IDBDatabase> | undefined;
export function database() {
  if (connection) return connection;
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("winext-running", 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore("session");
      open.result.createObjectStore("history", { keyPath: "id" }).createIndex("finishedAt", "finishedAt");
      open.result.createObjectStore("rest");
    };
    open.onsuccess = () => {
      open.result.onversionchange = () => { open.result.close(); connection = undefined; };
      resolve(open.result);
    };
    open.onerror = () => reject(open.error);
  }).catch(error => { connection = undefined; throw error; });
  return connection;
}

export async function readActive(): Promise<Run | null> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const read = db.transaction("session").objectStore("session").get("active");
    read.onsuccess = () => resolve(read.result ?? null);
    read.onerror = () => reject(read.error);
  });
}

export async function apply(command: Command) {
  const db = await database();
  const withHistory = command.kind === "start" || command.kind === "finish";
  return new Promise<{ active: Run | null; changed: boolean; finished: boolean; crossed: number[] }>((resolve, reject) => {
    const tx = db.transaction(withHistory ? ["session", "history"] : ["session"], "readwrite");
    const table = tx.objectStore("session");
    const read = table.get("active");
    const duplicate = command.kind === "start" ? tx.objectStore("history").getKey(command.id) : undefined;
    let active: Run | null = null, changed = false, finished = false;
    const crossed: number[] = [];
    function write() {
      const previous: Run | null = read.result ?? null;
      active = previous;
      if (duplicate?.result !== undefined) return;
      const result = step(previous, command, Date.now());
      active = result.active;
      changed = previous !== active;
      if (!changed) return;
      if (previous && active && command.kind === "fix") {
        for (let band = previous.peakBand + 5; band <= active.peakBand; band += 5) crossed.push(band);
      }
      if (active) table.put(active, "active");
      else table.delete("active");
      if (result.record) {
        tx.objectStore("history").add(result.record);
        finished = true;
      }
    }
    // Requests in one transaction execute in order. A retried start cannot resurrect a finished run.
    if (duplicate) duplicate.onsuccess = write;
    else read.onsuccess = write;
    tx.oncomplete = () => resolve({ active, changed, finished, crossed });
    tx.onabort = () => reject(tx.error);
  });
}

export async function readWeek(start: number, end: number, firstDay: string, lastDay: string) {
  const db = await database();
  return new Promise<{ runs: RunRecord[]; rest: string[] }>((resolve, reject) => {
    const tx = db.transaction(["history", "rest"]);
    const runs = tx.objectStore("history").index("finishedAt").getAll(IDBKeyRange.bound(start, end, false, true));
    const days = tx.objectStore("rest").getAllKeys(IDBKeyRange.bound(firstDay, lastDay));
    tx.oncomplete = () => resolve({ runs: runs.result.reverse(), rest: days.result.map(String) });
    tx.onabort = () => reject(tx.error);
  });
}

export async function markRest(day: string, marked: boolean) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("rest", "readwrite");
    const table = tx.objectStore("rest");
    if (marked) table.put(true, day);
    else table.delete(day);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
