export type Mode = "private" | "public";
export type Exercise = { id: string; title: string; format: "photo" | "video"; count: number };
export type Lesson = { title: string; exercises: Exercise[] };
export type Challenge = {
  type: "challenge";
  key: string;
  mode: Mode | "fixed";
  title: string;
  rules: string;
  category: string;
  level: string;
  days: number;
  start: string;
  hour: string;
  retention: number;
  logoRequested: boolean;
  status: "draft" | "personal" | "prepared" | "fixed" | "publication";
  publication?: Publication;
  submission?: { id: string; viewerId: string; revision: number; files: Record<string,string> };
  account?: {
    id: string;
    revision: number;
    logoId: string | null;
    souvenirId: string | null;
    status: "private" | "submitted" | "reviewed";
  };
  fixed?: { id: string; viewerId: string };
  lessons: Record<string, Lesson>;
};
export type Publication = {
  id: string; title: string; category: string; startsAt: string; expiresAt: string; months: number;
  days: number; revision: number; introId: string; logoId: string | null; logoRequested: boolean;
  owner: boolean; reviewer: boolean; joined: boolean; note: string | null;
  status: "pending" | "approved" | "changes_requested" | "rejected" | "expired";
};
export type DayTask = { id: string; title: string; done: boolean };
export type Checklist = { type: "checklist"; key: string; tasks: DayTask[]; confirmed: boolean; confirmedAt?: number };
export type Favorite = { type: "favorite"; key: string; item: string };
export type Attachment = { type: "file"; key: string; name: string; mime: string; stamp: string; savedAt?: number };
export type Opinion = { type: "opinion"; key: string; item: string; text: string; at: number };
export type Choice = { type: "choice"; key: string; value: string };
export type Participation = {
  type: "participation";
  key: string;
  item: string;
  title: string;
  start: string;
  days: number;
};
export type Entry = Challenge | Checklist | Favorite | Attachment | Opinion | Choice | Participation;
export const categories = ["ورزش", "رشد ذهنی", "آرامش درونی", "مهارتی"];
export const difficulties = ["مبتدی", "حرفه‌ای", "نخبگان"];
export const fa = (n: number) => n.toLocaleString("fa-IR");
export const today = () => {
  const t = new Date();
  return [
    t.getFullYear(),
    String(t.getMonth() + 1).padStart(2, "0"),
    String(t.getDate()).padStart(2, "0"),
  ].join("-");
};
export const blankLesson = (): Lesson => ({ title: "", exercises: [] });
export function newChallenge(mode: Challenge["mode"], key = "challenge:" + crypto.randomUUID()): Challenge {
  return {
    type: "challenge",
    key,
    mode,
    title: "",
    rules: "",
    category: "ورزش",
    level: "مبتدی",
    days: 5,
    start: today(),
    hour: "08:00",
    retention: 90,
    logoRequested: false,
    status: "draft",
    lessons: {},
  };
}
export const checklistKey = (item: string, day: number) => "list:" + item + ":" + day;
export const mediaKey = (item: string, slot: string) => "file:" + item + ":" + slot;
export const blankList = (key: string): Checklist => ({
  key,
  type: "checklist",
  tasks: [],
  confirmed: false,
});
export function challengeIssue(c: Challenge, hasIntro: boolean, hasFirstLesson: boolean, hasLogo = false) {
  if (!c.title.trim()) return "عنوان یا هدف چالش را بنویسید.";
  if (!Number.isSafeInteger(c.days) || c.days < 1) return "مدت چالش باید تعداد صحیح و مثبت روزها باشد.";
  if (c.mode === "private") return c.rules.trim() ? "" : "قوانین چالش را بنویسید.";
  if (!hasIntro) return "ویدئوی معرفی چالش را انتخاب کنید.";
  if (!c.logoRequested && !hasLogo) return "لوگو را انتخاب کنید یا درخواست طراحی لوگو بدهید.";
  if (!c.start || !c.hour) return "تاریخ و ساعت شروع را مشخص کنید.";
  if (!c.lessons["1"]?.title.trim()) return "اطلاعات جلسهٔ روز اول را تکمیل کنید.";
  if (!hasFirstLesson) return "ویدئوی جلسهٔ روز اول را انتخاب کنید.";
  return "";
}
