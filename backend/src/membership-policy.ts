export type PaidPlan = "pro" | "plus";
export type Plan = "basic" | "trial" | PaidPlan;
export type PaidPeriod = { plan: PaidPlan; startsAt: Date; endsAt: Date };
export const invitesRequired = 3;
const tehran = { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" } as const;
const gregorian = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", tehran);
const persian = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", tehran);

function calendarParts(format: Intl.DateTimeFormat, at: Date) {
  return Object.fromEntries(format.formatToParts(at).map(part => [part.type, part.value]));
}

export function quotaPeriod(at: Date) {
  const solar = calendarParts(persian, at);
  const civil = calendarParts(gregorian, at);
  return { day: civil.year + "-" + civil.month + "-" + civil.day, month: Number(solar.year) * 100 + Number(solar.month) };
}

export function quota(limit: number | null, used: number) {
  return { limit, used, remaining: limit === null ? null : Math.max(0, limit - used) };
}

export function entitlements(plan: Plan, duelsToday: number, challengesThisMonth: number) {
  const paid = plan === "pro" || plan === "plus";
  const duels = quota(plan === "basic" ? 2 : null, duelsToday);
  const publicChallenges = quota(plan === "plus" ? null : plan === "pro" ? 2 : 0, challengesThisMonth);
  return {
    quotas: { duels, publicChallenges },
    publicChallengeRetentionMonths: plan === "plus" ? 12 : plan === "pro" ? 3 : 0,
    permissions: {
      createPrivateChallenge: true, joinFixedChallenges: true, recordPerformance: true,
      setGoals: true, logTasks: true, listenToFreeAudio: true,
      createDuel: plan !== "basic", joinDuel: duels.remaining !== 0,
      createPublicChallenge: publicChallenges.remaining !== 0,
      publicChallengeEntry: paid ? "included" as const : "by_invitation" as const,
      earlyChallengeFinish: plan === "plus", subscriptionReminders: plan === "plus",
    },
  };
}

export function challengeAccess(plan: Plan, joinedAt: Date | null, lastPaidEnd: Date | null, accepted: number) {
  const paid = plan === "pro" || plan === "plus";
  if (joinedAt) {
    if (!paid && lastPaidEnd && joinedAt < lastPaidEnd) return "history_only" as const;
    return "member" as const;
  }
  return paid || accepted >= invitesRequired ? "can_join" as const : "locked" as const;
}
