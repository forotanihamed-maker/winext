import { digits, isoBirthDate } from "../account/calendar";

export type Language = "fa" | "en";
export type SampleAccount = {
  displayName: string;
  nationality: string;
  avatarJpeg: string;
  language: Language;
  birthDate: string;
  email: string;
};

const key = "winext:sample-account:v1";
const inviteKey = "winext:sample-invite:v1";
export const invitePattern = /^sample-[a-f0-9]{32}$/;
export const samplePhone = "+98 9•• ••• ••00";
export const initialAccount: SampleAccount = {
  displayName: "کاربر وینکست", nationality: "ایران", avatarJpeg: "",
  language: "fa", birthDate: "۱۳۸۰/۰۱/۰۱", email: "",
};
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseSample(raw: string | null): SampleAccount {
  if (!raw) return { ...initialAccount };
  try {
    const data = JSON.parse(raw);
    const field = (value: unknown, limit: number, fallback: string) =>
      typeof value === "string" && value.trim().length > 0 && value.length <= limit ? value.trim() : fallback;
    return {
      displayName: field(data.displayName, 80, initialAccount.displayName),
      nationality: field(data.nationality, 64, initialAccount.nationality),
      avatarJpeg: typeof data.avatarJpeg === "string" && data.avatarJpeg.length <= 65536 && /^\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(data.avatarJpeg) ? data.avatarJpeg : "",
      language: data.language === "en" ? "en" : "fa",
      birthDate: typeof data.birthDate === "string" && data.birthDate.length <= 10 && isoBirthDate(data.birthDate) ? data.birthDate : initialAccount.birthDate,
      email: typeof data.email === "string" && data.email.length <= 254 && emailPattern.test(data.email) ? data.email : "",
    };
  } catch { return { ...initialAccount }; }
}

export function readSample() {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function subscribeSample(update: () => void) {
  const storage = (event: StorageEvent) => { if (!event.key || event.key === key) update(); };
  window.addEventListener("storage", storage);
  window.addEventListener(key, update);
  return () => { window.removeEventListener("storage", storage); window.removeEventListener(key, update); };
}

export function validateSample(account: SampleAccount) {
  if (!account.displayName.trim() || account.displayName.trim().length > 80) return "name";
  if (!account.nationality.trim() || account.nationality.trim().length > 64) return "country";
  if (!isoBirthDate(account.birthDate)) return "birth";
  if (account.email.trim() && (account.email.trim().length > 254 || !emailPattern.test(account.email.trim()))) return "email";
  return null;
}

export async function saveSample(base: SampleAccount, draft: SampleAccount) {
  function commit() {
    const latest = parseSample(localStorage.getItem(key));
    for (const field of Object.keys(initialAccount) as (keyof SampleAccount)[]) {
      if (base[field] !== draft[field] && latest[field] !== base[field] && latest[field] !== draft[field]) throw new Error("conflict");
    }
    const changes = Object.fromEntries(Object.entries(draft).filter(([field, value]) => base[field as keyof SampleAccount] !== value));
    const updated: SampleAccount = { ...latest, ...changes };
    updated.displayName = updated.displayName.trim();
    updated.nationality = updated.nationality.trim();
    updated.email = updated.email.trim();
    updated.birthDate = digits(updated.birthDate);
    if (validateSample(updated)) throw new Error("invalid");
    localStorage.setItem(key, JSON.stringify(updated));
    window.dispatchEvent(new Event(key));
    return updated;
  }
  return navigator.locks ? navigator.locks.request(key, commit) : commit();
}

// Keep the invitation independent of mutable identity and contact fields.
export async function sampleInviteCode() {
  function getOrCreate() {
    const existing = localStorage.getItem(inviteKey);
    if (existing && invitePattern.test(existing)) return existing;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const code = "sample-" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(inviteKey, code);
    return code;
  }
  return navigator.locks ? navigator.locks.request(inviteKey, getOrCreate) : getOrCreate();
}

export function invitationUrl(code: string, appBase: URL) {
  if (!invitePattern.test(code)) throw new Error("invalid_invitation");
  const url = new URL("./", appBase);
  url.searchParams.set("invitation", code);
  return url.href;
}

// Fixtures from reference 49, never written to the score ledger or an authenticated account.
const samplePerformance = {
  points: 3350, honors: 12, challenges: 8, wins: 3,
  recent: [
    { badge: "level", date: "1404/06/25" },
    { badge: "morning", date: "1404/06/28" },
    { badge: "strength", date: "1404/06/05" },
  ],
} as const;

// Only fields in this projection reach the public card.
export function toPublicProfile(account: SampleAccount) {
  return { displayName: account.displayName, nationality: account.nationality, avatarJpeg: account.avatarJpeg, performance: samplePerformance };
}
export type PublicProfile = ReturnType<typeof toPublicProfile>;
