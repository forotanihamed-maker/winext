import { useSyncExternalStore } from "react";

export const tabs = ["challenges", "duel", "store"] as const;
export type Tab = (typeof tabs)[number];
export const screens = [
  "browse",
  "favorites",
  "create",
  "intro",
  "private",
  "public",
  "session",
  "day",
  "coach",
  "product",
  "membership",
  "duel-new",
  "prepare",
  "match",
  "history",
  "discuss",
  "pros",
  "honors",
  "growth-log",
  "souvenir",
  "levels",
] as const;
export type Screen = (typeof screens)[number];
export type HubRoute = { tab: Tab; screen: Screen; item: string; day: number; section: string; q: string };
export const embedded = () => location.pathname.endsWith("/progress.html");
const eventName = "winext-progress-route";
const allowedKey = /^[a-z0-9][a-z0-9:_-]{0,88}$/i;
export function readHub(search = location.search): HubRoute {
  const p = new URLSearchParams(search);
  const tab = tabs.find((t) => t === p.get("tab")) ?? "challenges";
  const screen = screens.find((s) => s === p.get("screen")) ?? "browse";
  const item = p.get("item") ?? "",
    day = Number(p.get("day") ?? 1);
  return {
    tab,
    screen,
    item: allowedKey.test(item) ? item : "",
    day: Number.isSafeInteger(day) && day >= 1 ? day : 1,
    section: (p.get("section") ?? "").slice(0, 40),
    q: (p.get("q") ?? "").slice(0, 100),
  };
}
export function hubUrl(options: Partial<HubRoute> = {}) {
  const p = new URLSearchParams();
  if (!embedded()) p.set("view", "progress");
  if (options.tab && options.tab !== "challenges") p.set("tab", options.tab);
  if (options.screen && options.screen !== "browse") p.set("screen", options.screen);
  if (options.item) p.set("item", options.item);
  if (options.day && options.day !== 1) p.set("day", String(options.day));
  if (options.section) p.set("section", options.section);
  if (options.q?.trim()) p.set("q", options.q.slice(0, 100));
  return (embedded() ? "./progress.html" : "") + "?" + p.toString();
}
export function visit(options: Partial<HubRoute>, replace = false) {
  const url = new URL(hubUrl(options), location.href);
  if (url.href === location.href) return;
  if (replace) history.replaceState(history.state, "", url);
  else history.pushState({ winextHub: true }, "", url);
  window.dispatchEvent(new Event(eventName));
}
export function backTo(fallback: Partial<HubRoute> = {}) {
  if (history.state?.winextHub) {
    history.back();
    return;
  }
  visit(fallback, true);
}
function subscribe(update: () => void) {
  window.addEventListener(eventName, update);
  window.addEventListener("popstate", update);
  return () => {
    window.removeEventListener(eventName, update);
    window.removeEventListener("popstate", update);
  };
}
export function useHubRoute() {
  const search = useSyncExternalStore(subscribe, () => location.search);
  return readHub(search);
}
export function normalizeSearch(s: string) {
  return s
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/(?:[\s\u200c_-]|\p{M})+/gu, "")
    .replace(/^@/, "");
}

export const liveDuelUrl = (params = new URLSearchParams()) =>
  (embedded() ? "/native-duels?" : "?view=duels&") +
  "from=progress" +
  (params.size ? "&" + params.toString() : "");
