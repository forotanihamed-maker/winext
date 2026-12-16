import { useCallback, useEffect, useRef, useState } from "react";
import { accountApi, hasAccountSession } from "../account/api";
import { roomCode } from "../duels/links";
import { embedded, hubUrl } from "./navigation";

type Access = {
  state: "locked" | "member" | "can_join" | "history_only";
  challengeId: string;
  viewerId: string;
  coach?: { participantCount: number };
  acceptedInvites: number;
  invitesRequired: number;
};
const configured: Record<string, string | undefined> = {
  domino: import.meta.env.VITE_DOMINO_CHALLENGE_ID,
  morning: import.meta.env.VITE_MORNING_CHALLENGE_ID,
};
export const invitationPattern = /^WXC-[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
function linkedId(item: string) {
  return item.startsWith("published:") ? item.slice(10) : configured[item] ?? "";
}
export function isLinkedChallenge(item: string) {
  return !embedded() && roomCode.test(linkedId(item));
}

export function useChallengeAccess(item: string) {
  const live = hasAccountSession();
  const path = isLinkedChallenge(item) ? "/membership/public-challenges/" + linkedId(item) : "";
  const [access, setAccess] = useState<Access>();
  const [paid, setPaid] = useState<boolean>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const locked = useRef(false);

  const refresh = useCallback(
    async (active: () => boolean = () => true) => {
      if (!live || !item) return;
      try {
        const [summary, record] = await Promise.all([
          accountApi<{ permissions: { publicChallengeEntry: string } }>("/me/membership"),
          path ? accountApi<Access>(path + "/access") : undefined,
        ]);
        if (active()) {
          setPaid(summary.permissions.publicChallengeEntry === "included");
          setAccess(record);
          setError("");
        }
      } catch (e) {
        if (active()) {
          setAccess(undefined);
          setError(e instanceof Error ? e.message : "دریافت وضعیت اشتراک ممکن نشد.");
        }
      }
    },
    [live, path, item]
  );

  useEffect(() => {
    let mounted = true;
    const sync = () => {
      if (!document.hidden) void refresh(() => mounted);
    };
    sync();
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      mounted = false;
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [refresh]);

  async function save(task: () => Promise<void>) {
    if (!live || !path || locked.current) return false;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "ثبت درخواست ممکن نشد.");
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function invite() {
    return save(async () => {
      const { inviteCode } = await accountApi<{ inviteCode: string }>(path + "/invitation", "PUT");
      const url = new URL(hubUrl({ screen: "intro", item }), location.href);
      url.searchParams.set("inv", inviteCode);
      setLink(url.href);
    });
  }
  function accept(code: string) {
    if (!invitationPattern.test(code)) return;
    return save(async () => {
      await accountApi("/membership/invitations/accept", "POST", { inviteCode: code });
      const url = new URL(location.href);
      url.searchParams.delete("inv");
      history.replaceState(history.state, "", url);
      await refresh();
    });
  }
  async function join() {
    if (!path) return true;
    if (access?.state === "member") return true;
    if (access?.state !== "can_join") return false;
    return save(async () => {
      const record = await accountApi<Access>(path + "/join", "PUT");
      if (record.state !== "member") throw new Error("عضویت در چالش تأیید نشد.");
      setAccess(record);
    });
  }
  return {
    live,
    bound: !!path,
    paid: live ? paid : !path && item === "morning",
    access,
    error,
    busy,
    link,
    invite,
    accept,
    join,
    refresh,
  };
}
