import { useSyncExternalStore } from "react";
import type { Entry, Attachment } from "./model";

let connection: Promise<IDBDatabase> | undefined;
const changed = "winext-progress-changed";
function db() {
  if (!connection)
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("winext-progress", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("entries", { keyPath: "key" });
        req.result.createObjectStore("media");
      };
      req.onsuccess = () => {
        const value = req.result;
        value.onversionchange = () => {
          value.close();
          connection = undefined;
        };
        resolve(value);
      };
      req.onerror = () => reject(req.error);
    }).catch((e: unknown) => {
      connection = undefined;
      throw e;
    });
  return connection;
}
let channel: BroadcastChannel | undefined;
function updates() {
  if (!channel && typeof BroadcastChannel === "function") channel = new BroadcastChannel(changed);
  return channel;
}
type StoredImage = { bytes: ArrayBuffer; type: string };
async function write<T extends Entry>(
  key: string,
  transform: (previous: T | undefined) => T | null,
  media?: File | StoredImage | null
) {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction(media === undefined ? ["entries"] : ["entries", "media"], "readwrite");
    const table = tx.objectStore("entries");
    const req = table.get(key);
    req.onsuccess = () => {
      try {
        const next = transform(req.result as T | undefined);
        if (next) table.put(next);
        else table.delete(key);
        if (media !== undefined) {
          const store = tx.objectStore("media");
          if (media) store.put(media, key);
          else store.delete(key);
        }
      } catch (e) {
        tx.abort();
        reject(e);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? Error("ذخیره روی دستگاه ممکن نشد."));
  });
  await refresh();
  updates()?.postMessage(key);
}
export const editEntry = write;
export async function clearSubmittedDraft(key: string) {
  const database = await db();
  await new Promise<void>((resolve,reject) => {
    const tx = database.transaction(["entries","media"],"readwrite");
    const range = IDBKeyRange.bound("file:" + key + ":", "file:" + key + ":\uffff");
    tx.objectStore("entries").delete(key);
    for (const store of ["entries","media"]) tx.objectStore(store).delete(range);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  await refresh();
  updates()?.postMessage(key);
}
export async function saveFile(key: string, file: File) {
  // Some WebKit stores stall on File writes. Buffer small photos before opening the transaction.
  const media = file.type.startsWith("image/") && file.size <= 10 * 1024 * 1024
    ? { bytes: await file.arrayBuffer(), type: file.type }
    : file;
  await write<Attachment>(
    key,
    () => ({ type: "file", key, name: file.name, mime: file.type, stamp: crypto.randomUUID(), savedAt: Date.now() }),
    media
  );
}
export async function readFile(key: string): Promise<Blob | undefined> {
  const database = await db();
  return new Promise((ok, no) => {
    const req = database.transaction("media").objectStore("media").get(key);
    req.onsuccess = () => {
      const media: Blob | StoredImage | undefined = req.result;
      if (!media || media instanceof Blob) ok(media);
      else ok(new Blob([media.bytes], { type: media.type }));
    };
    req.onerror = () => no(req.error);
  });
}
type ProgressData = { rows: Entry[]; ready: boolean; error: string };
let snapshot: ProgressData = { rows: [], ready: false, error: "" };
let nextRead = 0,
  lastApplied = 0;
const listeners = new Set<() => void>();
async function refresh() {
  const sequence = ++nextRead;
  let next: ProgressData;
  try {
    const database = await db();
    const rows = await new Promise<Entry[]>((resolve, reject) => {
      const request = database.transaction("entries").objectStore("entries").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    next = { rows, ready: true, error: "" };
  } catch {
    next = { ...snapshot, error: "دسترسی به حافظهٔ این دستگاه ممکن نشد." };
  }
  if (sequence <= lastApplied) return;
  lastApplied = sequence;
  snapshot = next;
  for (const notify of listeners) notify();
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    updates()?.addEventListener("message", refresh);
    void refresh();
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) updates()?.removeEventListener("message", refresh);
  };
}
export function useProgressData() {
  return useSyncExternalStore(subscribe, () => snapshot);
}
