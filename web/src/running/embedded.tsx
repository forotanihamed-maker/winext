import { createRoot } from "react-dom/client";
import { RunningView } from "./RunningView";
import { IconSymbols } from "../components/Icon";
import { VIEW_TITLES } from "../lib/preview";
import "../index.css";

// A packaged entry for Android. Every sports tab is a local URL with the same storage origin.
const requested = new URLSearchParams(location.search).get("view");
const view = requested === "yoyo" || requested === "run-week" ? requested : "run";
document.body.dataset.view = view;
document.title = VIEW_TITLES[view] + " | وینکست";
createRoot(document.getElementById("root")!).render(<><IconSymbols /><RunningView embedded ctx={{
  view, back: () => {
    if (document.referrer && new URL(document.referrer).origin === location.origin && new URL(document.referrer).pathname === location.pathname) history.back();
    else location.assign("/");
  }, link: href => ({ href }), openSheet: () => location.assign("/"),
}} /></>);
