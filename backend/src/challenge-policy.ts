import { AuthError } from "./auth-error.ts";
import { mediaUuid } from "./media-policy.ts";
import { subscriptionCalendarDays } from "./billing-calendar.ts";

type Input = Record<string, unknown>;

function text(value: unknown, limit: number) {
  if (typeof value !== "string" || !value.trim() || value.includes("\0") || value.trim().length > limit)
    throw new AuthError(400, "invalid_challenge_text");
  return value.trim();
}

function category(input: Input) {
  const value = input.category;
  if (typeof value !== "string" || !["ورزش", "رشد ذهنی", "آرامش درونی", "مهارتی"].includes(value))
    throw new AuthError(400, "invalid_challenge_category");
  return value;
}

function attachment(value: unknown) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !mediaUuid.test(value)) throw new AuthError(400, "invalid_challenge_media");
  return value.toLowerCase();
}

export function fixedSpec(input: Input) {
  if (!Array.isArray(input.calendar) || !input.calendar.length) throw new AuthError(400, "invalid_calendar");
  return { title: text(input.title, 100), category: category(input), calendar: input.calendar.map(day => text(day, 3000)) };
}

export function revision(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 2147483647)
    throw new AuthError(400, "invalid_revision");
  return value;
}

function object(value: unknown, keys: string[]) {
  if (!value || Array.isArray(value) || typeof value !== "object" || Object.keys(value).some(k => !keys.includes(k)))
    throw new AuthError(400, "invalid_calendar");
  return value as Input;
}

export function publicSpec(input: Input) {
  const { startsAt, months, lessons, logoRequested } = input;
  const introId = attachment(input.introId), logoId = attachment(input.logoId);
  if (!introId || typeof logoRequested !== "boolean" || logoRequested === !!logoId)
    throw new AuthError(400, "invalid_challenge_media");
  if (typeof startsAt !== "string" || !/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(startsAt)
      || !Number.isFinite(Date.parse(startsAt)) || new Date(startsAt).toISOString() !== startsAt)
    throw new AuthError(400, "invalid_start");
  if (months !== 3 && months !== 12) throw new AuthError(400, "invalid_retention");
  const days = subscriptionCalendarDays(new Date(startsAt), months);
  if (!Array.isArray(lessons) || !lessons.length || lessons.length > days)
    throw new AuthError(400, "invalid_calendar");
  const ids = new Set([introId, logoId]);
  const calendar = lessons.map(raw => {
    const lesson = object(raw, ["title","videoId","exercises"]);
    const videoId = attachment(lesson.videoId);
    if (!videoId || ids.has(videoId)) throw new AuthError(400, "invalid_challenge_media");
    ids.add(videoId);
    if (!Array.isArray(lesson.exercises) || lesson.exercises.length > 7) throw new AuthError(400, "invalid_exercises");
    const exercises = lesson.exercises.map((value: unknown) => {
      const {title,format,count} = object(value, ["title","format","count"]);
      if ((format !== "photo" && format !== "video") || typeof count !== "number" ||
          !Number.isInteger(count) || count < 1 || count > 7) throw new AuthError(400, "invalid_exercises");
      return { title: text(title,100), format, count };
    });
    return { title: text(lesson.title,120), videoId, exercises };
  });
  return { title:text(input.title,100), category:category(input), introId, logoId, logoRequested,
    startsAt, months, days, lessons:calendar, revision:revision(input.revision) };
}

export function reviewSpec(input: Input) {
  const {decision} = input;
  if (decision !== "approved" && decision !== "changes_requested" && decision !== "rejected")
    throw new AuthError(400, "invalid_decision");
  const logoId = attachment(input.logoId);
  if (decision !== "approved" && logoId) throw new AuthError(400, "invalid_challenge_media");
  return { decision, revision:revision(input.revision), logoId,
    note:decision === "approved" ? null : text(input.note,1500) };
}

export function personalSpec(input: Input) {
  const { level, days, sendToSupport = false } = input;
  if (typeof level !== "string" || !["مبتدی", "حرفه‌ای", "نخبگان"].includes(level))
    throw new AuthError(400, "invalid_challenge_level");
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 2147483647)
    throw new AuthError(400, "invalid_challenge_days");
  const logoId = attachment(input.logoId), souvenirId = attachment(input.souvenirId);
  if (typeof sendToSupport !== "boolean" || (sendToSupport && (!logoId || !souvenirId)))
    throw new AuthError(400, "support_requires_media");
  return {
    goal: text(input.goal, 100), rules: text(input.rules, 3000), category: category(input),
    level, days, logoId, souvenirId, sendToSupport, revision: revision(input.revision === undefined ? 0 : input.revision)
  };
}
