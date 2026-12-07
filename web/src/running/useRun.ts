import { useCallback, useEffect, useRef, useState } from "react";
import { apply, readActive } from "./storage";
import { validFix } from "./run";
import type { Command, LocationFix, Run } from "./run";

const signalLabels = {
  waiting: "در انتظار موقعیت دستگاه…",
  weak: "در انتظار موقعیت دقیق‌تر…",
  ready: "",
  denied: "دسترسی به مکان داده نشد. زمان‌سنج ادامه دارد.",
  unavailable: "فعلاً موقعیت دستگاه دریافت نمی‌شود. زمان‌سنج ادامه دارد.",
  unsupported: "مکان در این مرورگر در دسترس نیست. زمان‌سنج ادامه دارد.",
};

export function useRun(trackLocation = true) {
  const [active, setActive] = useState<Run | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [locationStatus, setLocationStatus] = useState<{ key: string; kind: keyof typeof signalLabels } | null>(null);
  const [retry, setRetry] = useState(0);
  const [weekRevision, setWeekRevision] = useState(0);
  const [visible, setVisible] = useState(() => !document.hidden);
  const [now, setNow] = useState(Date.now);
  const channel = useRef<BroadcastChannel | null>(null);

  const refresh = useCallback(() => readActive().then(snapshot => {
    setActive(snapshot);
    setNow(Date.now());
    setReady(true);
    setError("");
  }).catch(() => setError("خواندن سابقه از حافظهٔ این مرورگر ممکن نشد.")), []);

  useEffect(() => {
    const refreshVisible = () => {
      setVisible(!document.hidden);
      if (!document.hidden) { void refresh(); setWeekRevision(n => n + 1); }
    };
    void refresh();
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    if ("BroadcastChannel" in window) {
      channel.current = new BroadcastChannel("winext-running");
      channel.current.onmessage = event => {
        if (event.data !== "rest") void refresh();
        if (event.data === "finished" || event.data === "rest") setWeekRevision(n => n + 1);
      };
    }
    return () => {
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
      channel.current?.close(); channel.current = null;
    };
  }, [refresh]);

  const send = useCallback(async (command: Command) => {
    try {
      const result = await apply(command);
      setActive(result.active); setNow(Date.now()); setReady(true); setError("");
      if (!result.changed) return;
      channel.current?.postMessage(result.finished ? "finished" : "active");
      if (result.finished) {
        setWeekRevision(n => n + 1);
        setNotice("دویدن در سابقهٔ این دستگاه ثبت شد.");
      } else if (result.crossed.length) {
        const speeds = result.crossed.map(value => value.toLocaleString("fa-IR")).join("، ");
        setNotice("سرعت از " + speeds + " کیلومتر بر ساعت گذشت.");
      } else if (command.kind !== "fix") setNotice("");
    } catch { setError("ذخیرهٔ دویدن انجام نشد. حافظهٔ مرورگر را بررسی و دوباره تلاش کنید."); }
  }, []);

  const running = !!active && active.resumedAt !== null;
  const id = active?.id, leg = active?.leg;
  const key = [id, leg, retry].join(":");
  const available = !!navigator.geolocation && window.isSecureContext;
  const status = !available ? "unsupported" : locationStatus?.key === key ? locationStatus.kind : "waiting";
  useEffect(() => {
    if (!running || !visible) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [running, visible]);

  useEffect(() => {
    if (!trackLocation || !id || leg === undefined || !running || !visible || !available) return;
    let watching = true, first = true;
    const location = navigator.geolocation;
    const onPosition = (position: GeolocationPosition) => {
      if (!watching || document.hidden) return;
      const coords = position.coords;
      const sample: LocationFix = {
        lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy,
        at: position.timestamp, speed: coords.speed,
      };
      if (!validFix(sample, Date.now())) {
        setLocationStatus({ key, kind: "weak" });
        return;
      }
      setLocationStatus({ key, kind: "ready" });
      void send({ kind: "fix", id, leg, sample, first });
      first = false;
    };
    const onProblem = (problem: GeolocationPositionError) => {
      if (!watching) return;
      first = true;
      setLocationStatus({ key, kind: problem.code === 1 ? "denied" : "unavailable" });
    };
    let watch: number | undefined;
    try {
      watch = location.watchPosition(onPosition, onProblem, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    } catch {
      queueMicrotask(() => { if (watching) setLocationStatus({ key, kind: "unavailable" }); });
    }
    return () => { watching = false; if (watch !== undefined) location.clearWatch(watch); };
  }, [id, leg, running, visible, available, key, send, trackLocation]);

  function start() {
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, "0")).join("");
    return send({ kind: "start", id });
  }
  function change(kind: "pause" | "resume" | "finish") {
    if (active) return send({ kind, id: active.id, leg: active.leg });
  }
  function restChanged() { setWeekRevision(n => n + 1); channel.current?.postMessage("rest"); }
  return {
    active, ready, error, notice, signal: running ? signalLabels[status] : "",
    canRetryLocation: running && (status === "denied" || status === "unavailable"), now, weekRevision, start, change,
    restChanged, refresh, retryLocation: () => setRetry(n => n + 1),
  };
}
