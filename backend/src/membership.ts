import type { Pool, PoolClient } from "pg";
import { AuthError } from "./auth-error.ts";
import { entitlements, quotaPeriod, invitesRequired, type PaidPeriod, type Plan } from "./membership-policy.ts";

type Reader = Pool | PoolClient;
export async function serverTime(db: Reader): Promise<Date> {
  const { rows } = await db.query("SELECT clock_timestamp() AS at");
  return rows[0].at;
}

// Use the same order for both seats. NO KEY UPDATE is compatible with foreign-key checks.
export async function lockMembershipAccounts(db: PoolClient, ids: string[]) {
  const result = await db.query(
    "SELECT id FROM winext.users WHERE id=ANY($1::uuid[]) ORDER BY id FOR NO KEY UPDATE", [ids]);
  if (result.rowCount !== ids.length) throw new AuthError(401, "unknown_actor");
}

type MembershipRow = {
  plan: Plan; startsAt: Date; endsAt: Date | null; trialEndsAt: Date; lastPaidEnd: Date | null;
  duels: number; submissions: number;
};

export async function readMembership(db: Reader, user: string, at: Date) {
  const period = quotaPeriod(at);
  const { rows } = await db.query<MembershipRow>(`
    SELECT m.plan, m.starts_at AS "startsAt", m.ends_at AS "endsAt",
      m.trial_ends_at AS "trialEndsAt", m.last_paid_end AS "lastPaidEnd",
      (SELECT count(*)::int FROM winext.duels
        WHERE paired_on=$3::date AND (host_id=$1 OR guest_id=$1)) AS duels,
      (SELECT count(*)::int FROM winext.public_challenge_reservations
        WHERE owner_id=$1 AND quota_month=$4 AND status<>'rejected') AS submissions
    FROM winext.membership_at($1::uuid, $2::timestamptz) m`, [user, at, period.day, period.month]);
  const row = rows[0];
  if (!row) throw new AuthError(401, "unknown_actor");
  const { duels, submissions, ...membership } = row;
  return { ...membership, ...entitlements(membership.plan, duels, submissions), period, invitesRequired };
}

// The trusted billing service includes this write in the settlement transaction.
// The grant ID must remain stable when its source is retried.
export async function recordPaidPeriod(db: PoolClient, grantId: string, user: string, period: PaidPeriod) {
  if (!["pro", "plus"].includes(period.plan) || !(period.startsAt < period.endsAt) ||
      !Number.isFinite(period.startsAt.getTime()) || !Number.isFinite(period.endsAt.getTime())) {
    throw new AuthError(400, "invalid_subscription_period");
  }
  await lockMembershipAccounts(db, [user]);
  const params = [grantId, user, period.plan, period.startsAt, period.endsAt];
  const inserted = await db.query(`INSERT INTO winext.subscription_periods(id,user_id,plan,starts_at,ends_at)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`, params);
  if (!inserted.rowCount) {
    const same = await db.query(`SELECT 1 FROM winext.subscription_periods
      WHERE id=$1 AND user_id=$2 AND plan=$3 AND starts_at=$4 AND ends_at=$5`, params);
    if (!same.rowCount) throw new AuthError(409, "subscription_period_conflict");
  }
}
