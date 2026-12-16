import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { AuthError } from "./auth-error.ts";
import { transaction } from "./transaction.ts";
import { lockMembershipAccounts, readMembership, serverTime } from "./membership.ts";
import { publicChallengeAccess } from "./challenge-membership.ts";
import type { publicSpec, reviewSpec } from "./challenge-policy.ts";

const missing = () => new AuthError(404, "challenge_not_found");
const stale = () => new AuthError(409, "challenge_revision_conflict");
const fields = `c.challenge_id AS id, c.title, c.category, c.starts_at AS "startsAt", c.expires_at AS "expiresAt",
  c.months,c.revision,c.logo_id AS "logoId",c.intro_id AS "introId",c.logo_requested AS "logoRequested",
  r.owner_id=$1 AS owner, r.status='pending' AND r.owner_id<>$1 AND u.role IN ('content_admin','admin') AS reviewer,
  CASE WHEN c.changes_requested THEN 'changes_requested'
       WHEN r.status='approved' AND c.expires_at<=now() THEN 'expired' ELSE r.status END AS status,
  CASE WHEN r.owner_id=$1 THEN c.review_note END AS note,
  EXISTS(SELECT 1 FROM winext.public_challenge_members WHERE challenge_id=c.challenge_id AND user_id=$1) AS joined,
  (SELECT count(*)::int FROM winext.public_challenge_lessons WHERE challenge_id=c.challenge_id) AS days`;
const visible = ` FROM winext.public_challenges c JOIN winext.public_challenge_reservations r USING(challenge_id)
  JOIN winext.users u ON u.id=$1 WHERE (r.owner_id=$1 OR (r.status='approved' AND c.expires_at>now())
    OR (r.status='pending' AND u.role IN ('content_admin','admin')))`;

export async function listPublic(pool: Pool, user: string, after: string | null) {
  const { rows } = await pool.query("SELECT " + fields + visible +
    " AND ($2::uuid IS NULL OR c.challenge_id>$2) ORDER BY c.challenge_id LIMIT 51", [user,after]);
  return { viewerId:user, items:rows.slice(0,50), nextAfter:rows.length>50 ? rows[49].id : null };
}

export async function publicDetail(pool: Pool, user: string, id: string) {
  return transaction(pool, async db => {
    await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const {rows:[item]} = await db.query("SELECT " + fields + visible + " AND c.challenge_id=$2", [user,id]);
    if (!item) throw missing();
    const preview = (item.owner || item.reviewer) && item.status !== "expired" && item.status !== "rejected";
    const at = await serverTime(db);
    const access = item.status === "approved" && item.expiresAt > at
      ? await publicChallengeAccess(db,user,id,at) : null;
    const lessons = preview || access?.state === "member" ? (await db.query(`
      SELECT l.day,l.title,l.exercises,l.video_id AS "videoId" FROM winext.public_challenge_lessons l
      JOIN winext.media_assets m ON m.id=l.video_id WHERE l.challenge_id=$1 AND
        ($2 OR (m.release_from <= $3 AND m.release_until > $3)) ORDER BY day`, [id,preview,at])).rows : [];
    return { ...item, lessons, access, viewerId:user };
  });
}

// Lock the actual validated uploads, including on resubmission. Never trust a client duration or file type.
async function checkFiles(db: PoolClient, user: string, id: string, expected: Map<string,string>) {
  const {rows} = await db.query(`SELECT id,purpose FROM winext.media_assets WHERE id=ANY($1::uuid[]) AND owner_id=$2
    AND (challenge_id IS NULL OR challenge_id=$3) AND ready_at IS NOT NULL AND removed_at IS NULL
    ORDER BY id FOR UPDATE`, [[...expected.keys()],user,id]);
  if (rows.length !== expected.size || rows.some(file => expected.get(file.id) !== file.purpose) ||
      (await db.query("SELECT 1 FROM winext.personal_challenges WHERE logo_id=ANY($1::uuid[]) LIMIT 1", [[...expected.keys()]])).rowCount)
    throw new AuthError(422,"challenge_media_unavailable");
}

export async function submitPublic(pool: Pool, user: string, id: string, spec: ReturnType<typeof publicSpec>) {
  const fingerprint = createHash("sha256").update(JSON.stringify(spec)).digest("hex");
  return transaction(pool, async db => {
    await lockMembershipAccounts(db,[user]);
    const {rows:[old]} = await db.query(`SELECT r.owner_id,c.revision,c.changes_requested,c.fingerprint
      FROM winext.public_challenge_reservations r LEFT JOIN winext.public_challenges c USING(challenge_id)
      WHERE r.challenge_id=$1 FOR UPDATE OF r`,[id]);
    if (old && (old.owner_id !== user || !old.revision)) throw new AuthError(409,"challenge_id_conflict");
    if (old?.fingerprint === fingerprint) return { id, revision:old.revision };
    if ((old?.revision ?? 0) !== spec.revision || (old && !old.changes_requested)) throw stale();
    const at = await serverTime(db);
    const { quotas,period,publicChallengeRetentionMonths } = await readMembership(db,user,at);
    if (!publicChallengeRetentionMonths) throw new AuthError(403,"paid_plan_required");
    if (spec.months > publicChallengeRetentionMonths) throw new AuthError(403,"plus_required");
    if (quotas.publicChallenges.remaining === 0) throw new AuthError(409,"public_challenge_quota_reached");
    const expected = new Map([[spec.introId,"challenge_intro"]]);
    if (spec.logoId) expected.set(spec.logoId,"challenge_logo");
    for (const lesson of spec.lessons) expected.set(lesson.videoId,"challenge_lesson");
    await checkFiles(db,user,id,expected);
    const reservation = [id,user,period.month,at];
    if (old) {
      await db.query(`UPDATE winext.public_challenge_reservations SET quota_month=$3,submitted_at=$4,
        status='pending',reviewed_at=NULL,reviewed_by=NULL WHERE challenge_id=$1 AND owner_id=$2`, reservation);
      await db.query("UPDATE winext.media_assets SET challenge_id=NULL WHERE challenge_id=$1",[id]);
      await db.query("DELETE FROM winext.public_challenge_lessons WHERE challenge_id=$1",[id]);
    } else {
      const current = await db.query(`INSERT INTO winext.public_challenge_reservations
        (challenge_id,owner_id,quota_month,submitted_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,reservation);
      if (!current.rowCount) throw new AuthError(409,"challenge_id_conflict");
    }
    const {rows:[entry]} = await db.query(`INSERT INTO winext.public_challenges
      (challenge_id,title,category,starts_at,expires_at,months,intro_id,logo_id,logo_requested,revision,fingerprint)
      VALUES ($1,$2,$3,$4,(($4::timestamptz AT TIME ZONE 'Asia/Tehran')+make_interval(days=>$5)) AT TIME ZONE 'Asia/Tehran',
        $6,$7,$8,$9,$10,$11)
      ON CONFLICT (challenge_id) DO UPDATE SET title=$2,category=$3,starts_at=$4,expires_at=excluded.expires_at,
        months=$6,intro_id=$7,logo_id=$8,logo_requested=$9,revision=$10,fingerprint=$11,changes_requested=false,review_note=NULL
      RETURNING expires_at`, [id,spec.title,spec.category,spec.startsAt,spec.days,spec.months,
        spec.introId,spec.logoId,spec.logoRequested,spec.revision+1,fingerprint]);
    if (entry.expires_at <= at) throw new AuthError(400,"invalid_start");
    await db.query(`INSERT INTO winext.public_challenge_lessons (challenge_id,day,title,video_id,exercises)
      SELECT $1,d,lesson->>'title',(lesson->>'videoId')::uuid,lesson->'exercises'
      FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS calendar(lesson,d)`, [id,JSON.stringify(spec.lessons)]);
    await db.query("UPDATE winext.media_assets SET challenge_id=$1 WHERE id=ANY($2::uuid[])",[id,[...expected.keys()]]);
    return {id,revision:spec.revision+1};
  });
}

export async function reviewPublic(pool: Pool, user: string, id: string, spec: ReturnType<typeof reviewSpec>) {
  return transaction(pool, async db => {
    const allowed = await db.query("SELECT 1 FROM winext.users WHERE id=$1 AND role IN ('content_admin','admin') FOR SHARE",[user]);
    if (!allowed.rowCount) throw new AuthError(403,"forbidden");
    const {rows:[item]} = await db.query(`SELECT c.*,r.status,r.owner_id,r.reviewed_by FROM winext.public_challenges c
      JOIN winext.public_challenge_reservations r USING(challenge_id) WHERE challenge_id=$1 FOR UPDATE OF r,c`,[id]);
    if (!item) throw missing();
    if (user === item.owner_id) throw new AuthError(403,"forbidden");
    const {decision,revision,note,logoId} = spec;
    if (revision !== item.revision) throw stale();
    const result = {id,revision,status:decision};
    if (item.status !== "pending") {
      if (item.reviewed_by === user && (item.changes_requested ? "changes_requested" : item.status) === decision &&
          item.review_note === note && (!item.logo_requested || item.logo_id === logoId)) return result;
      throw stale();
    }
    const approve = decision === "approved";
    if (approve) {
      if (item.expires_at <= await serverTime(db)) throw new AuthError(409,"challenge_expired");
      if (item.logo_requested !== !!logoId) throw new AuthError(422,"challenge_logo_required");
      if (logoId) {
        await checkFiles(db,user,id,new Map([[logoId,"challenge_logo"]]));
        await db.query("UPDATE winext.media_assets SET challenge_id=$1 WHERE id=$2",[id,logoId]);
      }
      await db.query(`UPDATE winext.media_assets m SET released_by=$2,release_until=$3,
        release_from=CASE WHEN purpose='challenge_lesson' THEN
          (($4::timestamptz AT TIME ZONE 'Asia/Tehran')+make_interval(days =>
           (SELECT day-1 FROM winext.public_challenge_lessons WHERE video_id=m.id))) AT TIME ZONE 'Asia/Tehran'
          ELSE now() END WHERE challenge_id=$1`, [id,user,item.expires_at,item.starts_at]);
    }
    await db.query(`UPDATE winext.public_challenges SET changes_requested=$2,review_note=$3,
      logo_id=coalesce($4,logo_id) WHERE challenge_id=$1`,[id,decision==="changes_requested",note,logoId]);
    await db.query(`UPDATE winext.public_challenge_reservations SET status=$2,reviewed_by=$3,
      reviewed_at=clock_timestamp() WHERE challenge_id=$1`, [id,approve ? "approved" : "rejected",user]);
    return result;
  });
}
