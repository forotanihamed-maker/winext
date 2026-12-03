export type View = "home" | "calm";

export type PreviewState = {
  favorite: boolean;
  notificationsRead: boolean;
  meditationMinutes: number;
  focusJoined: boolean;
  dominoJoined: boolean;
  duelJoined: boolean;
  checklistDone: boolean;
  challengeName: string;
  demoProfile: boolean;
};

export const VIEW_TITLES: Record<View, string> = {
  home: "خانه",
  calm: "آرامش درونی",
};

export const STORAGE_KEY = "winext-preview";
export const DAILY_GOAL = 36;
export const STARTING_MINUTES = 21;
export const LEVEL_TARGET = 1500;

const DEFAULTS: PreviewState = {
  favorite: false,
  notificationsRead: false,
  meditationMinutes: 0,
  focusJoined: false,
  dominoJoined: false,
  duelJoined: false,
  checklistDone: false,
  challengeName: "",
  demoProfile: false,
};

export function loadState(): PreviewState {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<PreviewState>;
    const entries = Object.entries(DEFAULTS).map(([key, fallback]) => {
      const value = saved[key as keyof PreviewState];
      return [key, typeof value === typeof fallback ? value : fallback];
    });
    return Object.fromEntries(entries) as PreviewState;
  } catch {
    return { ...DEFAULTS };
  }
}

export function persist(state: PreviewState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Preview keeps working in browsers that block persistent storage.
  }
}

export type Stats = {
  added: number;
  minutes: number;
  course: number;
  level: number;
  xp: number;
  streak: number;
};

export function getStats(state: PreviewState): Stats {
  const added = Math.max(0, Math.min(10000, Math.floor(state.meditationMinutes)));
  const xp = 800 + added * 20;
  return {
    added,
    minutes: STARTING_MINUTES + added,
    course: Math.min(100, 72 + added),
    level: 7 + Math.floor(xp / LEVEL_TARGET),
    xp: xp % LEVEL_TARGET,
    streak: added ? 8 : 7,
  };
}

export const asset = (file: string) => `${import.meta.env.BASE_URL}assets/${file}`;
export const faNumber = new Intl.NumberFormat("fa-IR", { useGrouping: false });
export const faTime = new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2, useGrouping: false });

export function readView(): View {
  const requested = new URLSearchParams(location.search).get("view");
  return requested === "calm" ? "calm" : "home";
}

export function href(view: View) {
  return view === "home" ? "./" : "?view=calm";
}

export const WEEK_DAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
