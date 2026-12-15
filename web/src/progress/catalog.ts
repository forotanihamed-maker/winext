import push from "../../../mobile/assets/duels/push-card.webp";
import plank from "../../../mobile/assets/duels/plank-card.webp";
import squat from "../../../mobile/assets/duels/squat.webp";
import domino from "../assets/progress/domino.webp";
import club from "../../../mobile/assets/challenge/morning-club.webp";
import product from "../assets/progress/store-product.webp";
import { normalizeSearch } from "./navigation";

export type Card = {
  id: string;
  type: "challenge" | "duel" | "product";
  title: string;
  subtitle: string;
  art: string;
  keywords: string;
  duel?: { host:string; guest?:string; level:number; rounds:number; time:string; points:number };
};
export const catalogue: Card[] = [
  {
    id: "domino",
    type: "challenge",
    title: "دومینوی موفقیت!",
    subtitle: "با کارهای کوچک، شخصیت حرفه‌ای بساز",
    art: domino,
    keywords: "عادت هدف رشد ذهنی چالش عمومی",
  },
  {
    id: "morning",
    type: "challenge",
    title: "باشگاه ۵ صبحی‌ها",
    subtitle: "پنج روز برای ساختن عادت صبحگاهی",
    art: club,
    keywords: "پنج صبحی ها 5am club ورزش تمرین عمومی",
  },
  {
    id: "push_up",
    type: "duel",
    title: "شنا سوئدی",
    subtitle: "تمرین شمارش شنا",
    art: push,
    keywords: "شنا سوئدی دوئل رقابت pushup",
    duel: {host:"هلیا", guest:"آرش", level:1, rounds:3, time:"19:20", points:10},
  },
  {
    id: "plank",
    type: "duel",
    title: "پلانک",
    subtitle: "تمرین حفظ وضعیت",
    art: plank,
    keywords: "پلانک دوئل رقابت plank",
    duel: {host:"آرش", level:50, rounds:2, time:"16:45", points:5},
  },
  {
    id: "squat",
    type: "duel",
    title: "اسکات",
    subtitle: "تمرین شمارش اسکات",
    art: squat,
    keywords: "اسکوات اسکات دوئل squat",
    duel: {host:"پارسا", level:13, rounds:1, time:"18:00", points:5},
  },
  {
    id: "skin",
    type: "product",
    title: "پک مراقبت پوست",
    subtitle: "مجموعهٔ مراقبت روزانهٔ پوست",
    art: product,
    keywords: "فروشگاه محصول صورت پک پوست",
  },
];
export const getCard = (id: string) => catalogue.find((c) => c.id === id);
export const matches = (query: string, ...text: string[]) =>
  normalizeSearch(text.join(" ")).includes(normalizeSearch(query));
export const medals = [
  "رکورد ۵۰ شنا سوئدی",
  "موفقیت در چالش ۵ صبحی‌ها",
  "عضو باشگاه درصدی‌ها",
  "صعود به قله",
  "مجموع تمرینات ورزشی",
  "رشد ذهنی",
  "مطالعهٔ کتاب",
  "چالش‌های گروهی",
  "دوئل برنده",
  "فتح قله‌ها",
  "استمرار کل",
  "همنورد من",
];
export const medalArt = Object.entries(
  import.meta.glob<string>("../assets/progress/medal-*.webp", {
    eager: true,
    import: "default",
    query: "?url",
  })
)
  .sort(([a], [b]) => Number(a.match(/(\d+)\.webp/)?.[1]) - Number(b.match(/(\d+)\.webp/)?.[1]))
  .map(([, url]) => url);

export const leaderboard = [
  { id: "yuzarsiv", name: "YUZARSIV", rank: 1, score: 3000 },
  { id: "parsa", name: "parsa", rank: 2, score: 500 },
  { id: "amir_rz", name: "AMIR_RZ", rank: 3, score: 250 },
];
export const organizers = [
  { id: "yousef", name: "Yousef Abedi", rank: 1, level: 1 },
  { id: "behnam", name: "Behnam", rank: 2, level: 13 },
  { id: "armin", name: "Armin", rank: 3, level: 50 },
];
export const samplePeople = [...leaderboard, ...organizers];
