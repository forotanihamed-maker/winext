import { useCallback, useEffect, useRef, useState } from "react";
import { shuttles } from "./yoyo";
import type { Event } from "./yoyo";
import { updateYoyo } from "./yoyoStorage";
import type { Snapshot } from "./yoyoStorage";

const id = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, "0")).join("");

function scheduleBeeps(ctx: AudioContext, start: number, index: number, firstSchedule: boolean) {
  const shuttle = shuttles[index];
  const origin = ctx.currentTime + (start - Date.now()) / 1000;
  const tones: OscillatorNode[] = [];
  function tone(offset: number, hz: number, duration: number) {
    const when = origin + offset / 1000;
    if (when < ctx.currentTime - (firstSchedule ? 1 : 0)) return;
    const at = Math.max(when, ctx.currentTime);
    const oscillator = ctx.createOscillator(), gain = ctx.createGain();
    oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(.22, at + .012);
    gain.gain.setValueAtTime(.22, at + duration - .045);
    gain.gain.linearRampToValueAtTime(0, at + duration);
    oscillator.connect(gain); gain.connect(ctx.destination);
    oscillator.start(at); oscillator.stop(at + duration);
    tones.push(oscillator);
  }
  // Only queue the current shuttle. A missed or stopped test must not signal another start.
  tone(shuttle.start, 850, .32);
  tone(shuttle.turn, 1050, .28);
  tone(shuttle.back, 650, .42);
  return () => { for (const oscillator of tones) oscillator.disconnect(); };
}

export function useYoyo() {
  const [owner] = useState(id);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");
  const [silent, setSilent] = useState(false);
  const owned = useRef<string | null>(null);
  const starting = useRef<string | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const mounted = useRef(false);
  const audio = useRef<AudioContext | null>(null);
  const closeAudio = useCallback(() => {
    const ctx = audio.current;
    audio.current = null;
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
  }, []);

  const dispatch = useCallback(async (event: Event) => {
    try {
      const state = await updateYoyo(event);
      if (!mounted.current) return;
      owned.current = state.active?.owner === owner ? state.active.id : null;
      if (!owned.current && !starting.current) closeAudio();
      setSnapshot(state); setNow(Date.now()); setError("");
      if (event.kind !== "refresh" && event.kind !== "pulse") channel.current?.postMessage("update");
      return state;
    } catch { if (mounted.current) setError("خواندن یا ذخیرهٔ آزمون ممکن نشد. حافظهٔ دستگاه را بررسی کنید."); }
  }, [closeAudio, owner]);

  useEffect(() => {
    mounted.current = true;
    const refresh = () => { void dispatch({ kind: "refresh" }); };
    const interrupt = () => {
      closeAudio();
      const attemptId = owned.current ?? starting.current;
      if (attemptId) void dispatch({ kind: "interrupt", owner, id: attemptId });
    };
    const visibility = () => { if (document.hidden) interrupt(); else refresh(); };
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("winext-yoyo");
      channel.current.onmessage = refresh;
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("pagehide", interrupt);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      mounted.current = false;
      interrupt();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pagehide", interrupt);
      document.removeEventListener("visibilitychange", visibility);
      channel.current?.close(); channel.current = null;
    };
  }, [closeAudio, dispatch, owner]);

  const active = snapshot?.active;
  const activeId = active?.id, activeOwner = active?.owner, index = active?.index, started = active?.startedAt;
  useEffect(() => {
    const ctx = audio.current;
    if (!ctx || activeOwner !== owner || index === undefined || started === undefined) return;
    let cancel: (() => void) | undefined;
    let firstSchedule = true;
    const syncAudio = () => {
      if (ctx !== audio.current) return;
      if (ctx.state !== "running") {
        cancel?.();
        cancel = undefined;
        setSilent(true);
        return;
      }
      if (cancel) return;
      try {
        cancel = scheduleBeeps(ctx, started, index, firstSchedule);
        firstSchedule = false;
        setSilent(false);
      } catch {
        closeAudio();
        setSilent(true);
      }
    };
    ctx.onstatechange = syncAudio;
    syncAudio();
    return () => { ctx.onstatechange = null; cancel?.(); };
  }, [activeId, activeOwner, owner, index, started, closeAudio]);

  useEffect(() => {
    if (!activeId || index === undefined || started === undefined) return;
    const own = activeOwner === owner;
    const pulse = () => {
      if (!document.hidden) void dispatch(own ? { kind: "pulse", owner, id: activeId } : { kind: "refresh" });
    };
    const heartbeat = window.setInterval(pulse, own ? 1500 : 2100);
    const tick = window.setInterval(() => setNow(Date.now()), 180);
    const boundary = window.setTimeout(pulse, Math.max(1, started + shuttles[index].end - Date.now() + 1));
    return () => { clearInterval(heartbeat); clearInterval(tick); clearTimeout(boundary); };
  }, [activeId, activeOwner, index, started, owner, dispatch]);

  async function start() {
    if (!snapshot || snapshot.active || owned.current || starting.current) return;
    const attemptId = id();
    starting.current = attemptId;
    try {
      const ctx = new AudioContext();
      audio.current = ctx;
      void ctx.resume().catch(() => { if (audio.current === ctx) setSilent(true); });
    } catch { closeAudio(); setSilent(true); }
    const state = await dispatch({ kind: "start", owner, id: attemptId });
    starting.current = null;
    if (!state?.active || state.active.id !== attemptId) { owned.current = null; closeAudio(); }
  }
  const confirm = () => active && dispatch({ kind: "confirm", owner, id: active.id, index: active.index });
  const stop = () => active && dispatch({ kind: "stop", owner, id: active.id });
  return { snapshot, now, error, silent, own: active?.owner === owner, start, stop, confirm,
    retry: () => dispatch({ kind: "refresh" }) };
}
