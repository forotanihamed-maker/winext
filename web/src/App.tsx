import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { AppHeader } from "./components/AppHeader";
import { Dock } from "./components/Dock";
import { Sheet } from "./components/Sheet";
import { CalmView } from "./views/CalmView";
import { HomeView } from "./views/HomeView";
import {
  VIEW_TITLES,
  asset,
  getStats,
  loadState,
  persist,
  readView,
} from "./lib/preview";
import type { PreviewState, View } from "./lib/preview";
import type { Ctx, SheetName } from "./types";

function scrollToFocusCard() {
  if (location.hash !== "#focus-title") return;
  requestAnimationFrame(() => {
    document.getElementById("focus-title")?.scrollIntoView({ block: "center" });
  });
}

export default function App() {
  const [view, setView] = useState<View>(readView);
  const [state, setState] = useState<PreviewState>(loadState);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [toast, setToast] = useState("");
  const [playing, setPlaying] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const audioRef = useRef<HTMLAudioElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => getStats(state), [state]);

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

  const go = useCallback((to: string) => {
    const next = new URL(to, location.href);
    if (next.href !== location.href) history.pushState(null, "", next);
    const target = readView();
    setView(target);
    setSheet(null);
  }, []);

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
      setSheet(name);
      if (name === "notifications") save("notificationsRead", true);
    },
    [save],
  );

  const closeSheet = useCallback(() => setSheet(null), []);

  useEffect(() => {
    const onPopState = () => {
      const target = readView();
      setView(target);
      setSheet(null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    document.body.dataset.view = view;
    document.title = `${VIEW_TITLES[view]} | وینکست`;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      view === "calm" ? "#082525" : "#02070d",
    );
    frameRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
    if (view !== "calm") audioRef.current?.pause();
    scrollToFocusCard();
  }, [view]);

  async function toggleSound() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
    } catch (error) {
      if ((error as DOMException).name !== "AbortError") {
        announce("پخش صدا ممکن نشد. دوباره امتحان کنید.");
      }
    }
  }

  const ctx: Ctx = useMemo(
    () => ({ view, state, stats, save, go, link, openSheet, closeSheet, announce }),
    [view, state, stats, save, go, link, openSheet, closeSheet, announce],
  );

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
            {view === "calm" && <CalmView ctx={ctx} playing={playing} onToggleSound={toggleSound} />}
          </main>
          {view === "home" && <Dock />}
        </div>
      </div>
      <Sheet name={sheet} ctx={ctx} />
      <div className="toast" role="status" aria-live="polite" data-show={toast ? "true" : undefined}>
        {toast}
      </div>
      <audio
        ref={audioRef}
        src={asset("forest-rain.mp3")}
        preload="none"
        loop
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
    </div>
  );
}
