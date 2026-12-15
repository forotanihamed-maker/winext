import { useCallback, useEffect, useRef, useState } from "react";
import { accountApi, hasAccountSession } from "../account/api";

export type InboxEvent = {
  id: string;
  kind: "energy" | "invitation_accepted" | "challenge_joined" | "duel_paired";
  actorName: string | null;
  sourceId: string | null;
  createdAt: string;
  seen: boolean;
};
export function useInbox() {
  const [items, setItems] = useState<InboxEvent[]>([]),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false);
  const live = hasAccountSession(),
    generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    if (!hasAccountSession()) {
      setItems([]);
      setError("");
      setReady(true);
      return;
    }
    try {
      const data = await accountApi<{ items: InboxEvent[] }>("/me/inbox");
      if (request === generation.current) {
        setItems(data.items);
        setError("");
        setReady(true);
      }
    } catch (e) {
      if (request === generation.current) {
        setError(e instanceof Error ? e.message : "دریافت پیام‌ها ممکن نشد.");
        setReady(true);
      }
    }
  }, []);
  useEffect(() => {
    const counter = generation;
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    visible();
    const timer = live ? setInterval(visible, 60000) : undefined;
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", visible);
    return () => {
      ++counter.current;
      clearInterval(timer);
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [live, refresh]);
  const read = useCallback(async (ids: string[]) => {
    if (!ids.length || !hasAccountSession()) return;
    try {
      await accountApi("/me/inbox/read", "POST", { ids });
      ++generation.current;
      setItems((old) => old.map((e) => (ids.includes(e.id) ? { ...e, seen: true } : e)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "ثبت خوانده‌شدن ممکن نشد.");
    }
  }, []);
  return { items, live, ready, error, refresh, read };
}
