export type View = "home" | "goals" | "calm" | "mind" | "activities" | "personal" | "routines" | "run" | "run-week" | "yoyo" | "progress" | "records" | "companions";

export type PreviewState = {
  levelPercent: 70 | 50 | 13 | 1;
  favorite: boolean;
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
  goals: "اهداف من",
  progress: "پیشرفت",
  records: "رکوردها",
  companions: "همنورد من",
  activities: "نظم شخصی",
  personal: "وینر",
  routines: "روتین و خواب",
  run: "دویدن",
  "run-week": "سابقهٔ دویدن",
  yoyo: "آزمون یویو",
  calm: "آرامش درونی",
  mind: "رشد ذهنی",
};

export const STORAGE_KEY = "winext-preview";
const DEFAULTS: PreviewState = {
  levelPercent: 50,
  favorite: false,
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
      if (key === "levelPercent") return [key, value === 1 || value === 13 || value === 50 || value === 70 ? value : fallback];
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

export const asset = (file: string) => `${import.meta.env.BASE_URL}assets/${file}`;
export const faNumber = new Intl.NumberFormat("fa-IR", { useGrouping: false });
export const faTime = new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2, useGrouping: false });

export function readView(): View {
  const requested = new URLSearchParams(location.search).get("view");
  return requested && Object.hasOwn(VIEW_TITLES, requested) ? requested as View : location.pathname.endsWith("/progress.html") ? "progress" : "home";
}

export function href(view: View) {
  return view === "home" && !location.pathname.endsWith("/progress.html") ? "./" : `?view=${view}`;
}

export const WEEK_DAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
