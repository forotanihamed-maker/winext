import { invitePattern } from "./sample";

export type ProfileSection = "growth" | "details" | "public" | "invite" | "developers" | "support";
export type ProfileScreen = ProfileSection | "received" | "invalid";
const signal = "winext-profile-navigation";

export function readProfileScreen(): ProfileScreen | null {
  const query = new URLSearchParams(location.search);
  const incoming = query.get("invitation");
  if (incoming !== null) return invitePattern.test(incoming) ? "received" : "invalid";
  const section = query.get("person");
  return section === "growth" || section === "details" || section === "public" || section === "invite" || section === "support" || section === "developers" ? section : null;
}
export function subscribeProfile(update: () => void) {
  window.addEventListener("popstate", update);
  window.addEventListener(signal, update);
  return () => { window.removeEventListener("popstate", update); window.removeEventListener(signal, update); };
}
export function profileMenuIsOpen() {
  return new URLSearchParams(location.search).get("menu") === "profile";
}

export function openProfileMenu() {
  if (profileMenuIsOpen()) return;
  const url = new URL(location.href);
  url.searchParams.set("menu", "profile");
  history.pushState({ winextProfileMenu: true }, "", url);
  window.dispatchEvent(new Event(signal));
}

export function returnToProfileMenu(embedded: boolean) {
  if (history.state?.winextProfile && (embedded || profileMenuIsOpen())) {
    history.back();
    return;
  }
  const url = new URL(location.href);
  url.searchParams.delete("person");
  if (!embedded) url.searchParams.set("menu", "profile");
  history.replaceState(null, "", url);
  window.dispatchEvent(new Event(signal));
}

export function closeProfileMenu() {
  if (history.state?.winextProfileMenu) {
    history.back();
    return;
  }
  const url = new URL(location.href);
  url.searchParams.delete("menu");
  history.replaceState(history.state, "", url);
  window.dispatchEvent(new Event(signal));
}

export function profileUrl(section: ProfileSection) {
  const url = new URL(location.href);
  url.searchParams.delete("invitation");
  url.searchParams.set("person", section);
  return url.href;
}
export function openProfile(section: ProfileSection) {
  if (section === readProfileScreen()) return;
  history.pushState({ winextProfile: true }, "", profileUrl(section));
  window.dispatchEvent(new Event(signal));
}
export function closeProfile(embedded: boolean) {
  if (history.state?.winextProfile) { history.back(); return; }
  if (embedded) { location.assign("/"); return; }
  const url = new URL(location.href);
  url.searchParams.delete("person");
  url.searchParams.delete("invitation");
  history.replaceState(history.state, "", url);
  window.dispatchEvent(new Event(signal));
}
