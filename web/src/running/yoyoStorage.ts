import { database } from "./storage";
import { advance } from "./yoyo";
import type { Attempt, Event, Result } from "./yoyo";

export type Snapshot = { active: Attempt | null; last: Result | null };
const stateKey = "yoyo:session";
const resultKey = (id: string) => "yoyo:finished:" + id;

// A single read/write transaction serializes phones' tabs, score confirmations, and a retried finish.
export async function updateYoyo(event: Event): Promise<Snapshot> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("session", "readwrite");
    const table = tx.objectStore("session");
    const read = table.get(stateKey);
    const duplicate = event.kind === "start" ? table.getKey(resultKey(event.id)) : null;
    let snapshot: Snapshot;
    function write() {
      const previous: Snapshot = read.result ?? { active: null, last: null };
      snapshot = previous;
      if (duplicate?.result !== undefined) return;
      const result = advance(previous.active, event, Date.now());
      if (result.active === previous.active && !result.result) return;
      snapshot = { active: result.active, last: result.result ?? previous.last };
      table.put(snapshot, stateKey);
      if (result.result) table.add(result.result, resultKey(result.result.id));
    }
    if (duplicate) duplicate.onsuccess = write;
    else read.onsuccess = write;
    tx.oncomplete = () => resolve(snapshot);
    tx.onabort = () => reject(tx.error);
  });
}
