import { accountApi } from "../account/api";
import { uploadEvidence } from "../achievements/api";
import { challengeIssue, fa, mediaKey, newChallenge, type Attachment, type Challenge, type Entry, type Exercise, type Publication } from "./model";
import { readFile } from "./storage";

export const publicationLabels = {
  pending:"در انتظار بررسی", changes_requested:"نیاز به اصلاح", approved:"منتشرشده", rejected:"رد شده", expired:"پایان ماندگاری",
};
export type Detail = Publication & {
  viewerId: string;
  lessons: { day: number; title: string; videoId: string; exercises: Omit<Exercise,"id">[] }[];
  access: {state: string} | null;
};
export const mediaUrl = (id: string) => "/api/media/" + id + "/content";
export function publicRow(item: Publication): Challenge {
  const local = new Date(new Date(item.startsAt).getTime() + 210 * 60000).toISOString();
  return { ...newChallenge("public","published:" + item.id), status:"publication", publication:item,
    title:item.title, category:item.category, days:item.days, logoRequested:item.logoRequested,
    retention:item.months === 12 ? 365 : 90, start:local.slice(0,10), hour:local.slice(11,16) };
}

export function publicDraft(viewerId: string, detail?: Detail): Challenge {
  const id = detail?.id ?? crypto.randomUUID(), revision = detail?.revision ?? 0;
  const draft = newChallenge("public","draft:" + id + ":" + revision);
  const files: Record<string,string> = {};
  if (detail) {
    const {title,category,days,start,hour,retention,logoRequested} = publicRow(detail);
    Object.assign(draft,{title,category,days,start,hour,retention,logoRequested});
    files.intro = detail.introId;
    if (detail.logoId) files.logo = detail.logoId;
    for (const lesson of detail.lessons) {
      files["lesson-" + lesson.day] = lesson.videoId;
      draft.lessons[lesson.day] = { title:lesson.title,
        exercises:lesson.exercises.map(x=>({...x,id:crypto.randomUUID()})) };
    }
  }
  draft.submission = { viewerId,id,revision,files };
  return draft;
}

export async function sendPublic(c: Challenge, rows: Entry[], progress: (text: string) => void) {
  const {id,revision,files,viewerId} = c.submission!;
  const selected = new Map(rows.filter((x): x is Attachment=>x.type==="file").map(x=>[x.key,x]));
  const local = (slot: string) => selected.get(mediaKey(c.key,slot));
  const has = (slot: string) => !!local(slot) || !!files[slot];
  const issue = challengeIssue(c,has("intro"),has("lesson-1"),has("logo"));
  if (issue) throw new Error(issue);
  if (c.days > (c.retention === 365 ? 366 : 93)) throw new Error("تعداد روزها از دورهٔ ماندگاری بیشتر است.");
  for (let day=1;day<=c.days;day++) {
    if (!c.lessons[day]?.title.trim() || !has("lesson-" + day))
      throw new Error("نام و ویدئوی جلسهٔ روز " + fa(day) + " را تکمیل کنید.");
  }
  const startsAt = new Date(c.start+"T"+c.hour+":00+03:30").toISOString();
  const membership = await accountApi<{viewerId:string;publicChallengeRetentionMonths:number;quotas:{publicChallenges:{remaining:number|null}}}>("/me/membership");
  if (membership.viewerId!==viewerId) throw new Error("حساب تغییر کرده است. صفحه را تازه کنید.");
  if (!membership.publicChallengeRetentionMonths) throw new Error("برای ارسال چالش عمومی اشتراک پرو یا پرو+ نیاز است.");
  if (c.retention===365 && membership.publicChallengeRetentionMonths<12) throw new Error("ماندگاری یک‌ساله مخصوص اشتراک پرو+ است.");
  if (membership.quotas.publicChallenges.remaining===0) {
    const saved = await accountApi<Publication>("/public-challenges/"+id).catch(()=>null);
    if (!saved?.owner || saved.revision !== revision+1) throw new Error("سهمیهٔ ساخت چالش عمومی این ماه تمام شده است.");
  }
  async function upload(slot: string, purpose: "challenge_intro"|"challenge_logo"|"challenge_lesson") {
    const file = local(slot);
    if (!file) return files[slot];
    const blob = await readFile(file.key);
    if (!blob) throw new Error("فایل انتخاب‌شده در دسترس نیست. آن را دوباره انتخاب کنید.");
    await uploadEvidence(file.stamp,new File([blob],file.name,{ type:file.mime }),purpose);
    return file.stamp;
  }
  progress("در حال ارسال معرفی و لوگو…");
  const introId = await upload("intro","challenge_intro");
  const logoId = c.logoRequested ? null : await upload("logo","challenge_logo");
  const lessons = [];
  for (let day=1;day<=c.days;day++) {
    progress("ارسال جلسهٔ " + fa(day) + " از " + fa(c.days));
    const {title,exercises} = c.lessons[day];
    const videoId = await upload("lesson-" + day,"challenge_lesson");
    lessons.push({title,videoId,exercises:exercises.map(({title,format,count})=>({title,format,count}))});
  }
  await accountApi("/me/public-challenges/" + id,"PUT",{
    revision,title:c.title,category:c.category,startsAt,months:c.retention===365 ? 12 : 3,
    logoRequested:c.logoRequested,introId,logoId,lessons,
  },60000);
}
