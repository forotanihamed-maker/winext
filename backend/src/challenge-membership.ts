import type { Pool, PoolClient } from "pg";
import { transaction } from "./transaction.ts";
import { AuthError } from "./auth-error.ts";
import { challengeAccess, invitesRequired } from "./membership-policy.ts";
import { lockMembershipAccounts, readMembership, serverTime } from "./membership.ts";

type ReservationStatus = "pending" | "approved" | "rejected";
const reservationFields = 'challenge_id AS "challengeId", owner_id AS "ownerId", quota_month AS "quotaMonth", status';
export const invitationCode = /^WXC-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;

export async function reservePublicChallenge(pool: Pool, user: string, id: string) {
  return transaction(pool, async db => {
    await lockMembershipAccounts(db, [user]);
    const existing = await db.query("SELECT " + reservationFields +
      " FROM winext.public_challenge_reservations WHERE challenge_id=$1", [id]);
    if (existing.rowCount) {
      if (existing.rows[0].ownerId !== user) throw new AuthError(409, "challenge_id_conflict");
      return existing.rows[0];
    }
    const at = await serverTime(db);
    const { quotas, period } = await readMembership(db, user, at);
    if (quotas.publicChallenges.limit === 0) throw new AuthError(403, "paid_plan_required");
    if (quotas.publicChallenges.remaining === 0) throw new AuthError(409, "public_challenge_quota_reached");
    const saved = await db.query(`INSERT INTO winext.public_challenge_reservations
      (challenge_id,owner_id,quota_month,submitted_at) VALUES ($1,$2,$3,$4)
      ON CONFLICT (challenge_id) DO NOTHING RETURNING ` + reservationFields, [id, user, period.month, at]);
    if (!saved.rowCount) throw new AuthError(409, "challenge_id_conflict");
    return saved.rows[0];
  });
}

export async function reviewReservation(pool: Pool, reviewer: string, id: string, decision: unknown) {
  if (decision !== "approved" && decision !== "rejected") throw new AuthError(400, "invalid_decision");
  return transaction(pool, async db => {
    const authorized = await db.query(`SELECT 1 FROM winext.users
      WHERE id=$1 AND role IN ('content_admin','admin') FOR SHARE`, [reviewer]);
    if (!authorized.rowCount) throw new AuthError(403, "forbidden");
    const { rows } = await db.query<{status: ReservationStatus}>(
      "SELECT status FROM winext.public_challenge_reservations WHERE challenge_id=$1 FOR UPDATE", [id]);
    if (!rows.length) throw new AuthError(404, "challenge_not_found");
    if ((await db.query("SELECT 1 FROM winext.public_challenges WHERE challenge_id=$1",[id])).rowCount)
      throw new AuthError(409, "content_review_required");
    if (rows[0].status !== decision) {
      if (rows[0].status !== "pending") throw new AuthError(409, "reservation_already_reviewed");
      await db.query(`UPDATE winext.public_challenge_reservations
        SET status=$2, reviewed_by=$3, reviewed_at=clock_timestamp() WHERE challenge_id=$1`, [id, decision, reviewer]);
    }
    return { challengeId: id, status: decision };
  });
}

export async function publicChallengeAccess(db: PoolClient, user: string, id: string, at: Date) {
  const { rows } = await db.query<{joinedAt: Date | null; acceptedInvites: number; participantCount: number | null}>(`
    SELECT m.joined_at AS "joinedAt",
      CASE WHEN r.owner_id=$2 THEN
        (SELECT count(*)::int FROM winext.public_challenge_members WHERE challenge_id=r.challenge_id)
      END AS "participantCount",
      (SELECT count(*)::int FROM winext.challenge_invite_acceptances WHERE challenge_id=r.challenge_id
        AND inviter_id=$2) AS "acceptedInvites"
    FROM winext.public_challenge_reservations r
    LEFT JOIN winext.public_challenge_members m ON m.challenge_id=r.challenge_id AND m.user_id=$2
    WHERE r.challenge_id=$1 AND r.status='approved' AND NOT EXISTS
      (SELECT 1 FROM winext.public_challenges WHERE challenge_id=$1 AND expires_at <= $3)`, [id, user, at]);
  if (!rows.length) throw new AuthError(404, "challenge_not_found");
  const { plan, lastPaidEnd } = await readMembership(db, user, at);
  const { joinedAt, acceptedInvites, participantCount } = rows[0];
  const state = challengeAccess(plan, joinedAt, lastPaidEnd, acceptedInvites);
  return { challengeId: id, viewerId: user, state, acceptedInvites, invitesRequired, joinedAt,
    ...(participantCount === null ? {} : { coach: { participantCount } }) };
}

export async function joinPublicChallenge(pool: Pool, user: string, id: string) {
  return transaction(pool, async db => {
    await lockMembershipAccounts(db, [user]);
    const at = await serverTime(db);
    const access = await publicChallengeAccess(db, user, id, at);
    if (access.state === "member") return access;
    if (access.state === "history_only") throw new AuthError(403, "subscription_expired");
    if (access.state === "locked") throw new AuthError(403, "challenge_invitations_required");
    await db.query("INSERT INTO winext.public_challenge_members (challenge_id,user_id,joined_at) VALUES ($1,$2,$3)",
      [id, user, at]);
    if (access.coach) access.coach.participantCount++;
    return { ...access, state: "member" as const, joinedAt: at };
  });
}

export async function issueInvitation(pool: Pool, user: string, id: string) {
  return transaction(pool, async db => {
    const eligible = await db.query(
      `SELECT 1 FROM winext.public_challenge_reservations WHERE challenge_id=$1 AND status='approved'
       AND NOT EXISTS (SELECT 1 FROM winext.public_challenges WHERE challenge_id=$1 AND expires_at <= now())`, [id]);
    if (!eligible.rowCount) throw new AuthError(404, "challenge_not_found");
    await db.query(`INSERT INTO winext.challenge_invitations (challenge_id,inviter_id) VALUES ($1,$2)
      ON CONFLICT (challenge_id,inviter_id) DO NOTHING`, [id, user]);
    const {rows} = await db.query("SELECT code FROM winext.challenge_invitations WHERE challenge_id=$1 AND inviter_id=$2", [id, user]);
    return { challengeId: id, inviteCode: "WXC-" + rows[0].code };
  });
}

// Called both by authenticated acceptance and by OTP verification with an explicit challenge code.
export async function acceptInvitation(db: PoolClient, user: string, code: string) {
  const token = invitationCode.exec(code);
  if (!token) throw new AuthError(400, "invalid_invitation");
  const { rows } = await db.query<{id: string; inviter: string}>(`SELECT i.challenge_id AS id, i.inviter_id AS inviter
    FROM winext.challenge_invitations i JOIN winext.public_challenge_reservations r USING (challenge_id)
    WHERE i.code=$1 AND r.status='approved' AND NOT EXISTS
      (SELECT 1 FROM winext.public_challenges WHERE challenge_id=i.challenge_id AND expires_at <= now())`, [token[1]]);
  if (!rows.length) throw new AuthError(404, "invitation_not_found");
  const { id, inviter } = rows[0];
  if (inviter === user) throw new AuthError(409, "self_invitation");
  const saved = await db.query(`INSERT INTO winext.challenge_invite_acceptances (challenge_id,inviter_id,invitee_id)
    VALUES ($1,$2,$3) ON CONFLICT (challenge_id,invitee_id) DO NOTHING`, [id, inviter, user]);
  if (!saved.rowCount) {
    const previous = await db.query(`SELECT 1 FROM winext.challenge_invite_acceptances
      WHERE challenge_id=$1 AND inviter_id=$2 AND invitee_id=$3`, [id, inviter, user]);
    if (!previous.rowCount) throw new AuthError(409, "invitation_already_attributed");
  }
  return { challengeId: id, accepted: true };
}
