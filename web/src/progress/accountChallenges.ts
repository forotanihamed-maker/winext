import { useEffect, useState } from "react";
import { accountApi, hasAccountSession } from "../account/api";
import { uploadEvidence } from "../achievements/api";
import { newChallenge, type Challenge, type Publication } from "./model";
import { publicRow } from "./publicChallenges";
import { embedded } from "./navigation";
import { useProgressData } from "./storage";

type Personal = NonNullable<Challenge["account"]> & {
  goal: string; rules: string; days: number; level: string; category: string; start: string;
};
type Fixed = { id: string; title: string; category: string; days: number; start: string | null };
export type FixedDay = Fixed & { day: number; activity: string };
export type PickedFile = { id: string; file: File };
type Page<T> = { items: T[]; nextAfter: string | null; viewerId: string };
const personalPath = "/me/personal-challenges";
const refreshEvent = "winext-challenges-refresh";
export const refreshChallenges = () => window.dispatchEvent(new Event(refreshEvent));
export const supportLabels = { private: "خصوصی", submitted: "ارسال‌شده به پشتیبانی", reviewed: "بررسی‌شده توسط پشتیبانی" };
export const accountChallengesEnabled = () => !embedded() && hasAccountSession();

export function newPersonal(id: string): Challenge {
  return {
    ...newChallenge("private", "personal:" + id),
    account: { id, revision: 0, logoId: null, souvenirId: null, status: "private" },
  };
}
function personalRow(item: Personal): Challenge {
  const { goal, rules, level, category, days, start, ...account } = item;
  return { ...newPersonal(item.id), title: goal, rules, level, category, days, start, status: "personal", account };
}

export async function savePersonal(c: Challenge, logo: PickedFile | undefined, movie: PickedFile | undefined, sendToSupport: boolean) {
  const current = c.account!;
  if (logo) await uploadEvidence(logo.id, logo.file, "challenge_logo");
  if (movie) await uploadEvidence(movie.id, movie.file, "souvenir");
  const item = await accountApi<Personal>(personalPath + "/" + current.id, "PUT", {
    goal: c.title, rules: c.rules, days: c.days, level: c.level, category: c.category,
    logoId: logo?.id ?? current.logoId, souvenirId: movie?.id ?? current.souvenirId,
    revision: current.revision, sendToSupport,
  });
  return personalRow(item);
}

async function loadPages<T>(path: string, row: (item: T, viewer: string) => Challenge, active: () => boolean) {
  const rows: Challenge[] = [];
  let viewerId = "";
  let after: string | null = null;
  do {
    const result: Page<T> = await accountApi(path + (after ? "?after=" + after : ""));
    if (!active()) return { rows:[],viewerId:"" };
    if (viewerId && viewerId !== result.viewerId) throw new Error("account_changed");
    viewerId = result.viewerId;
    for (const item of result.items) rows.push(row(item, result.viewerId));
    after = result.nextAfter;
  } while (after);
  return {rows,viewerId};
}

// Remote definitions and attachments stay out of the guest's shared IndexedDB.
export function useChallengeLibrary(enabled = true) {
  const local = useProgressData();
  const live = enabled && accountChallengesEnabled();
  const [library, setLibrary] = useState<{ items: Challenge[]; error: string; viewerId?: string }>();
  useEffect(() => {
    if (!live) return;
    let version = 0;
    function load() {
      const request = ++version;
      const active = () => request === version;
      void Promise.all([
        loadPages<Personal>(personalPath, personalRow, active),
        loadPages<Publication>("/public-challenges", publicRow, active),
        loadPages<Fixed>("/fixed-challenges", (item, viewerId) => ({
          ...newChallenge("fixed", "fixed:" + item.id), status: "fixed",
          title: item.title, days: item.days, category: item.category, start: item.start ?? "",
          fixed: { id: item.id, viewerId },
        }), active),
      ]).then(([personal, publications, fixed]) => {
        const {viewerId} = publications;
        if (personal.viewerId !== viewerId || fixed.viewerId !== viewerId) throw new Error("account_changed");
        if (active()) setLibrary({ items: [...personal.rows, ...publications.rows, ...fixed.rows], viewerId, error: "" });
      }).catch(() => {
        if (active()) setLibrary({ items: [], error: "دریافت چالش‌های حساب ممکن نشد. دوباره تلاش کنید." });
      });
    }
    function reload() {
      setLibrary(undefined);
      load();
    }
    load();
    window.addEventListener(refreshEvent, reload);
    return () => { version++; window.removeEventListener(refreshEvent, reload); };
  }, [live]);
  const viewerId = live ? library?.viewerId : undefined;
  const localRows = local.rows.filter(row => row.type !== "challenge" || !row.submission ||
    (row.submission.viewerId === viewerId && !library?.items.some(item=>item.publication?.id===row.submission?.id &&
      item.publication!.revision > row.submission!.revision)));
  return {
    ...local,
    viewerId,
    rows: live && library ? [...library.items, ...localRows] : localRows,
    loading: live && !library,
    accountError: live ? library?.error : "",
  };
}
