import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { About } from "./About";
import { Tutorial } from "./Tutorial";
import { closeHelp, readHelp, subscribeHelp } from "./navigation";
import "./help.css";

export function HelpLayer({ embedded = false }: { embedded?: boolean }) {
  const section = useSyncExternalStore(subscribeHelp, readHelp);
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!section || !dialog.current) return;
    const element = dialog.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.showModal();
    element.querySelector<HTMLElement>("#help-title")?.focus({ preventScroll: true });
    return () => {
      if (element.open) element.close();
      if (trigger?.isConnected && trigger !== document.body) trigger.focus({ preventScroll: true });
    };
  }, [section]);
  useEffect(() => {
    if (!section) return;
    const previous = document.title;
    document.title = (section === "tutorial" ? "آموزش برنامه" : "درباره ما و قوانین") + " | وینکست";
    if (!embedded && import.meta.env.PROD && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("./planner-sw.js").catch(() => {});
    }
    return () => { document.title = previous; };
  }, [section, embedded]);
  if (!section) return null;
  const close = () => closeHelp(embedded);
  return <dialog ref={dialog} className={"help-dialog help-" + section + "-dialog"} aria-labelledby="help-title" dir="rtl"
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => {
      if (event.target !== event.currentTarget || section !== "tutorial") return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
    }}>
    {section === "about" ? <About close={close} /> : <Tutorial close={close} embedded={embedded} />}
  </dialog>;
}
