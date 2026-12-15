import { useEffect, useState } from "react";
import { localDay } from "../lib/solo";
import { completedPractice } from "../lib/useSolo";
import { readWeek } from "../running/storage";
import { completedShuttlesBetween } from "../running/yoyoStorage";
import { dayKey, entries, localDate } from "./planner";

const empty = { D: false, I: false, S: false, C: false };
export function useDiscActivity(selected: string | null, enabled: boolean) {
  const [snapshot, setSnapshot] = useState({ day: "", letters: empty });
  useEffect(() => {
    if (!enabled) return;
    let active = true,
      generation = 0,
      timer = 0;
    async function refresh() {
      const current = ++generation;
      const now = new Date(),
        midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime() + 30);
      const day = selected ?? dayKey(now),
        start = localDate(day),
        end = localDate(day);
      start.setHours(0, 0, 0, 0);
      end.setHours(24, 0, 0, 0);
      const soloDay = localDay(start);
      const [discipline, running, calm, mind] = await Promise.all(
        [
          entries().then((rows) =>
            rows.some((r) => r.kind === "routine" && r.done && r.key.startsWith("routine:" + day + ":"))
          ),
          readWeek(+start, +end, day, day).then(
            ({ runs }) => runs.some((r) => r.elapsedMs > 0) || completedShuttlesBetween(+start, +end)
          ),
          completedPractice("calm", soloDay),
          completedPractice("mind", soloDay),
        ].map((result) => result.catch(() => false))
      );
      if (active && current === generation)
        setSnapshot({ day, letters: { D: discipline, I: running, S: calm, C: mind } });
    }
    const channels =
      typeof BroadcastChannel === "undefined"
        ? []
        : ["winext-personal", "winext-running", "winext-yoyo"].map((name) => new BroadcastChannel(name));
    channels.forEach((channel) => {
      channel.onmessage = (event) => {
        if (channel.name !== "winext-running" || event.data === "finished") void refresh();
      };
    });
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    const stored = (e: StorageEvent) => {
      if (e.key === "winext-solo-changed") visible();
    };
    void refresh();
    window.addEventListener("focus", visible);
    window.addEventListener("storage", stored);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      clearTimeout(timer);
      channels.forEach((c) => c.close());
      window.removeEventListener("focus", visible);
      window.removeEventListener("storage", stored);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [selected, enabled]);
  return enabled && (!selected || snapshot.day === selected) ? snapshot.letters : empty;
}
