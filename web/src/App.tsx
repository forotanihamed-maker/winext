import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { openProfileMenu } from "./profile/navigation";
import { AppHeader } from "./components/AppHeader";
import { useInbox } from "./lib/useInbox";
import { useSolo } from "./lib/useSolo";
import { Dock } from "./components/Dock";
import { Sheet } from "./components/Sheet";
import { pageWithoutHelp } from "./help/navigation";
import { CalmView } from "./views/CalmView";
import { PersonalView } from "./personal/PersonalView";
import { GoalsView } from "./personal/GoalsView";
import { OrganizationView } from "./views/OrganizationView";
import { HomeView } from "./views/HomeView";
import { RunningView } from "./running/RunningView";
import {
  VIEW_TITLES,
  href,
  loadState,
  persist,
  readView,
} from "./lib/preview";
import type { PreviewState, View } from "./lib/preview";
import type { Ctx, SheetName } from "./types";

const RecordsView = lazy(async () => ({default:(await import("./achievements/RecordsView")).RecordsView}));
const CompanionsView = lazy(async () => ({default:(await import("./achievements/CompanionsView")).CompanionsView}));
const ProgressView = lazy(async () => ({default:(await import("./views/ProgressView")).ProgressView}));

function underlyingPage() {
  const url = new URL(pageWithoutHelp());
  url.searchParams.delete("menu");
  url.searchParams.delete("person");
  url.searchParams.delete("invitation");
  return url.href;
}

function scrollToFocusCard() {
  if (location.hash !== "#focus-title") return;
  requestAnimationFrame(() => {
    document.getElementById("focus-title")?.scrollIntoView({ block: "center" });
  });
}

export default function App() {
  const [view, setView] = useState<View>(readView);
  const [state, setState] = useState<PreviewState>(loadState);
  const [sheet, setSheet] = useState<Exclude<SheetName, "menu"> | null>(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);
  const frameRef = useRef<HTMLDivElement>(null);
  const winnerReturnUrl = useRef<string | null>(null);
  const pageUrl = useRef(underlyingPage());

  const inbox = useInbox();
  const refreshInbox = inbox.refresh;
  const solo = useSolo(view === "calm" || view === "mind" ? view : null);

  const save = useCallback(function save<K extends keyof PreviewState>(
    key: K,
    value: PreviewState[K],
  ) {
    setState((prev) => {
      const next = { ...prev, [key]: value };
      persist(next);
      return next;
    });
  }, []);

  const announce = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(""), 2650);
  }, []);

  const go = useCallback((to: string, replace = false) => {
    const next = new URL(to, location.href);
    if (location.pathname.endsWith("/progress.html") && next.searchParams.get("view") === "run" && "WinextInvite" in window) {
      location.assign("./sports.html");
      return;
    }
    if (next.href !== location.href) {
      const current = readView();
      const destination = next.searchParams.get("view");
      if (replace) history.replaceState(null, "", next);
      else if (current === "personal" && destination === "activities") {
        if (history.state?.winnerParent) {
          if (winnerReturnUrl.current) return;
          winnerReturnUrl.current = next.href;
          history.back();
          return;
        }
        // Closing a bookmarked drawer must also work without a previous hub entry.
        history.replaceState(null, "", next);
      } else {
        const fromActivities = current === "activities" && destination === "personal";
        const fromWinner = current === "personal" && destination === "goals";
        const goalDay = next.searchParams.get("day");
        if (fromWinner && goalDay) {
          const parent = new URL(location.href);
          parent.searchParams.set("day", goalDay);
          history.replaceState(history.state, "", parent);
        }
        const entryState = fromActivities ? { winnerParent: true }
          : fromWinner ? { winnerGoal: true }
          : destination === "progress" ? { winextHub: true } : null;
        history.pushState({ ...entryState, winextPage:true }, "", next);
      }
    }
    pageUrl.current = underlyingPage();
    const target = readView();
    setView(target);
    if (target === "progress") window.dispatchEvent(new Event("winext-progress-route"));
    setSheet(null);
  }, []);

  const back = useCallback((fallback: View = "home") => {
    if (history.state?.winextPage || history.state?.winextHub) history.back();
    else go(href(fallback), true);
  }, [go]);

  const link = useCallback(
    (to: string) => ({
      href: to,
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }
        event.preventDefault();
        go(to);
      },
    }),
    [go],
  );

  const openSheet = useCallback(
    (name: SheetName) => {
      if (name === "menu") { openProfileMenu(); return; }
      setSheet(name);
      if (name === "notifications") void refreshInbox();
    },
    [refreshInbox],
  );

  const closeSheet = useCallback(() => setSheet(null), []);

  useEffect(() => {
    const onPopState = () => {
      // Closing help returns focus to the existing menu and keeps the selected day.
      if (underlyingPage() === pageUrl.current && !winnerReturnUrl.current) return;
      const target = readView();
      if (target === "activities" && winnerReturnUrl.current) {
        // Carry the selected day onto the existing activities entry when closing the drawer.
        history.replaceState(history.state, "", winnerReturnUrl.current);
      }
      winnerReturnUrl.current = null;
      pageUrl.current = underlyingPage();
      setView(target);
      setSheet(null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    document.body.dataset.view = view === "mind" ? "calm" : view;
    document.body.dataset.activity = view;
    document.title = `${VIEW_TITLES[view]} | وینکست`;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      view !== "home" ? "#082525" : "#02070d",
    );
    frameRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
    scrollToFocusCard();
  }, [view]);

  const ctx: Ctx = useMemo(
    () => ({ view, state, solo, inbox, save, go, back, link, openSheet, closeSheet, announce }),
    [view, state, solo, inbox, save, go, back, link, openSheet, closeSheet, announce],
  );

  const guestPlanner = view === "activities" || view === "personal" || view === "routines";
  const runningView = view === "run" || view === "run-week" || view === "yoyo";
  useEffect(() => {
    if (!location.pathname.endsWith("/progress.html") && import.meta.env.PROD && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("./planner-sw.js").catch(() => { /* Online use and IndexedDB remain available. */ });
    }
  }, []);

  if (view === "records" || view === "companions") return (
    <Suspense fallback={<main dir="rtl" role="status">در حال بارگذاری…</main>}>
      {view === "records" ? <RecordsView ctx={ctx}/> : <CompanionsView ctx={ctx}/>}
      <Sheet name={sheet} ctx={ctx}/>
    </Suspense>
  );
  if (view === "progress") return <Suspense fallback={<main dir="rtl" role="status">در حال باز کردن پیشرفت…</main>}><ProgressView ctx={ctx}/><Sheet name={sheet} ctx={ctx}/></Suspense>;
  if (view === "goals") return <><GoalsView ctx={ctx}/><Sheet name={sheet} ctx={ctx}/></>;
  if (runningView) return <><RunningView ctx={ctx} /><Sheet name={sheet} ctx={ctx} /></>;

  if (guestPlanner) {
    return <>
      {view === "activities"
        ? <main className="activity-stage"><OrganizationView ctx={ctx} /></main>
        : <PersonalView ctx={ctx} />}
      <Sheet name={sheet} ctx={ctx} />
    </>;
  }

  return (
    <div className="app-page">
      <div className="device">
        <div className="frame" ref={frameRef}>
          <a className="skip-link" href="#main">
            رفتن به محتوای اصلی
          </a>
          <AppHeader ctx={ctx} />
          <main id="main" tabIndex={-1}>
            {view === "home" && <HomeView ctx={ctx} />}
            {view !== "home" && <CalmView key={view} ctx={ctx} />}
          </main>
          {view === "home" && <Dock link={link} view={view} />}
        </div>
      </div>
      <Sheet name={sheet} ctx={ctx} />
      <div className="toast" role="status" aria-live="polite" data-show={toast ? "true" : undefined}>
        {toast}
      </div>
    </div>
  );
}
