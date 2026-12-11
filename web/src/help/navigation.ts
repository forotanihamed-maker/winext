export type HelpSection = "tutorial" | "about";
const signal = "winext-help-navigation";

export function readHelp(): HelpSection | null {
  const section = new URLSearchParams(location.search).get("help");
  return section === "about" || section === "tutorial" ? section : null;
}

export function subscribeHelp(update: () => void) {
  window.addEventListener("popstate", update);
  window.addEventListener(signal, update);
  return () => {
    window.removeEventListener("popstate", update);
    window.removeEventListener(signal, update);
  };
}

export function pageWithoutHelp() {
  const url = new URL(location.href);
  url.searchParams.delete("help");
  return url.href;
}

export function pushHelp(url: URL) {
  history.pushState({ winextHelp: true }, "", url);
  window.dispatchEvent(new Event(signal));
}

export function closeHelp(embedded: boolean) {
  if (history.state?.winextHelp) { history.back(); return; }
  if (embedded) { location.assign("/"); return; }
  history.replaceState(history.state, "", pageWithoutHelp());
  window.dispatchEvent(new Event(signal));
}
