import type { Pool, PoolClient } from "pg";
import { AuthError } from "./auth-error.ts";
import type { fixedSpec, personalSpec } from "./challenge-policy.ts";
import { transaction } from "./transaction.ts";

type Personal = ReturnType<typeof personalSpec>;
type Fixed = ReturnType<typeof fixedSpec>;
const missing = () => new AuthError(404, "challenge_not_found");
const conflict = () => new AuthError(409, "challenge_changed");

async function requireStaff(db: PoolClient, user: string, role: "content_admin" | "support_admin") {
  const allowed = await db.query("SELECT 1 FROM winext.users WHERE id=$1 AND role IN ('admin',$2) FOR SHARE", [user, role]);
  if (!allowed.rowCount) throw new AuthError(403, "forbidden");
}

function page<T extends { id: string }>(rows: T[]) {
  return { items: rows.slice(0, 50), nextAfter: rows.length > 50 ? rows[49].id : null };
}

const fixedFields = `f.id, f.title, f.category, cardinality(f.calendar) AS days, f.published_at AS "publishedAt",
  (m.joined_at AT TIME ZONE 'Asia/Tehran')::date::text AS start`;

export async function publishFixed(pool: Pool, actor: string, id: string, spec: Fixed) {
  return transaction(pool, async db => {
    await requireStaff(db, actor, "content_admin");
    // Publishing the full, ordered calendar is atomic. Existing members always see the same days.
    await db.query(`INSERT INTO winext.fixed_challenges(id,publisher_id,title,category,calendar)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`, [id, actor, spec.title, spec.category, spec.calendar]);
    const { rows } = await db.query(`SELECT id, published_at AS "publishedAt", cardinality(calendar) AS days
      FROM winext.fixed_challenges WHERE id=$1 AND publisher_id=$2 AND title=$3 AND category=$4 AND calendar=$5`,
      [id, actor, spec.title, spec.category, spec.calendar]);
    if (!rows.length) throw conflict();
    return rows[0];
  });
}

export async function listFixed(pool: Pool, user: string, after: string | null) {
  const { rows } = await pool.query(`SELECT ${fixedFields} FROM winext.fixed_challenges f
    LEFT JOIN winext.fixed_challenge_members m ON f.id=m.challenge_id AND m.user_id=$1
    WHERE ($2::uuid IS NULL OR f.id>$2) ORDER BY f.id LIMIT 51`, [user, after]);
  return { ...page(rows), viewerId: user };
}

export async function fixedDay(pool: Pool, user: string, id: string, day: number, join: boolean) {
  return transaction(pool, async db => {
    if (join) {
      await db.query(`INSERT INTO winext.fixed_challenge_members(challenge_id,user_id)
        SELECT id,$2 FROM winext.fixed_challenges WHERE id=$1 ON CONFLICT DO NOTHING`, [id, user]);
    }
    const { rows } = await db.query(`SELECT ${fixedFields}, f.calendar[$3] AS activity, $3::integer AS day
      FROM winext.fixed_challenges f JOIN winext.fixed_challenge_members m ON m.challenge_id=f.id
      WHERE f.id=$1 AND m.user_id=$2 AND $3 BETWEEN 1 AND cardinality(f.calendar)`, [id, user, day]);
    if (!rows.length) throw missing();
    return rows[0];
  });
}

const personalFields = `id, goal, rules, category, level, days, revision, logo_id AS "logoId", souvenir_id AS "souvenirId",
  (created_at AT TIME ZONE 'Asia/Tehran')::date::text AS start, submitted_at AS "submittedAt", reviewed_at AS "reviewedAt",
  CASE WHEN reviewed_at IS NOT NULL THEN 'reviewed' WHEN submitted_at IS NOT NULL THEN 'submitted'
       ELSE 'private' END AS status`;

async function checkMedia(db: PoolClient, user: string, spec: Personal) {
  const ids = [spec.logoId, spec.souvenirId].filter(id => id !== null);
  if (!ids.length) return;
  const { rows } = await db.query(`SELECT id,purpose FROM winext.media_assets
    WHERE id=ANY($1::uuid[]) AND owner_id=$2 AND ready_at IS NOT NULL AND removed_at IS NULL
      AND challenge_id IS NULL ORDER BY id FOR UPDATE`, [ids, user]);
  if (rows.length !== ids.length || rows.some(file =>
    file.purpose !== (file.id === spec.logoId ? "challenge_logo" : "souvenir")))
    throw new AuthError(422, "challenge_media_unavailable");
}

export async function savePersonal(pool: Pool, user: string, id: string, spec: Personal) {
  return transaction(pool, async db => {
    await checkMedia(db, user, spec);
    const values = [id, user, spec.goal, spec.rules, spec.category, spec.level, spec.days, spec.logoId, spec.souvenirId, spec.sendToSupport];
    if (spec.revision === 0) {
      const created = await db.query(`INSERT INTO winext.personal_challenges
        (id,owner_id,goal,rules,category,level,days,logo_id,souvenir_id,submitted_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $10 THEN now() END)
        ON CONFLICT (id) DO NOTHING RETURNING ${personalFields}`, values);
      if (created.rowCount) return created.rows[0];
    }
    const { rows: [old] } = await db.query(`SELECT ${personalFields} FROM winext.personal_challenges
      WHERE id=$1 AND owner_id=$2 FOR UPDATE`, [id,user]);
    if (!old) throw missing();
    if (old.goal === spec.goal && old.rules === spec.rules && old.category === spec.category &&
        old.level === spec.level && old.days === spec.days && old.logoId === spec.logoId &&
        old.souvenirId === spec.souvenirId && Boolean(old.submittedAt) === spec.sendToSupport) return old;
    if (spec.revision !== old.revision) throw conflict();
    const { rows } = await db.query(`UPDATE winext.personal_challenges SET goal=$3,rules=$4,category=$5,level=$6,
        days=$7,logo_id=$8,souvenir_id=$9,submitted_at=CASE WHEN $10 THEN now() END,
        reviewed_at=NULL,reviewed_by=NULL,revision=revision+1
      WHERE id=$1 AND owner_id=$2 RETURNING ${personalFields}`, values);
    return rows[0];
  });
}

export async function listPersonal(pool: Pool, user: string, after: string | null) {
  const { rows } = await pool.query(`SELECT ${personalFields} FROM winext.personal_challenges
    WHERE owner_id=$1 AND ($2::uuid IS NULL OR id>$2) ORDER BY id LIMIT 51`, [user,after]);
  return { ...page(rows), viewerId:user };
}

export async function getPersonal(pool: Pool, user: string, id: string) {
  const { rows } = await pool.query(`SELECT ${personalFields} FROM winext.personal_challenges
    WHERE id=$1 AND owner_id=$2`, [id,user]);
  if (!rows.length) throw missing();
  return rows[0];
}

export async function supportQueue(pool: Pool, actor: string, after: string | null) {
  return transaction(pool, async db => {
    await requireStaff(db, actor, "support_admin");
    const { rows } = await db.query(`SELECT ${personalFields} FROM winext.personal_challenges
      WHERE submitted_at IS NOT NULL AND reviewed_at IS NULL AND ($1::uuid IS NULL OR id>$1)
      ORDER BY id LIMIT 51`, [after]);
    return page(rows);
  });
}

export async function acknowledgePersonal(pool: Pool, actor: string, id: string, revision: number) {
  return transaction(pool, async db => {
    await requireStaff(db, actor, "support_admin");
    const { rows } = await db.query(`UPDATE winext.personal_challenges
      SET reviewed_at=COALESCE(reviewed_at,now()), reviewed_by=COALESCE(reviewed_by,$2)
      WHERE id=$1 AND revision=$3 AND submitted_at IS NOT NULL AND (reviewed_by IS NULL OR reviewed_by=$2)
      RETURNING id,revision,reviewed_at AS "reviewedAt"`, [id,actor,revision]);
    if (!rows.length) throw missing();
    return rows[0];
  });
}
