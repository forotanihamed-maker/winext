import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable } from "node:stream";
import type { Pool, PoolClient } from "pg";
import { AuthError } from "./auth-error.ts";
import { subscriptionCalendarDays } from "./billing-calendar.ts";
import { publicChallengeAccess } from "./challenge-membership.ts";
import { inspectMedia, spoolMedia } from "./media-inspect.ts";
import type { MediaSpec } from "./media-policy.ts";
import type { MediaConfig, MediaStore } from "./media-store.ts";
import { transaction } from "./transaction.ts";

type Asset = MediaSpec & {
  id: string;
  owner: string;
  objectId: string;
  uploadUntil: Date;
  readyAt: Date | null;
  durationMs: number | null;
  removedAt: Date | null;
  challengeId: string | null;
  releaseFrom: Date | null;
  releaseUntil: Date | null;
};
const columns = `id, owner_id AS owner, object_id AS "objectId", purpose, content_type AS "contentType", byte_size AS "byteSize",
  sha256, upload_until AS "uploadUntil", ready_at AS "readyAt", duration_ms AS "durationMs", removed_at AS "removedAt",
  challenge_id AS "challengeId", release_from AS "releaseFrom", release_until AS "releaseUntil"`;
const missing = () => new AuthError(404, "media_not_found");

async function asset(db: Pool | PoolClient, id: string, owner?: string, lock = false) {
  const { rows } = await db.query<Asset>(
    "SELECT " +
      columns +
      " FROM winext.media_assets WHERE id=$1 AND ($2::uuid IS NULL OR owner_id=$2)" +
      (lock ? " FOR UPDATE" : ""),
    [id, owner ?? null]
  );
  if (!rows[0]) throw missing();
  return rows[0];
}
function pending(row: Asset) {
  if (row.removedAt) throw missing();
  if (row.readyAt) throw new AuthError(409, "media_already_ready");
  if (row.uploadUntil.getTime() <= Date.now()) throw new AuthError(410, "media_upload_expired");
}
export function mediaInfo(row: Asset) {
  return {
    id: row.id,
    purpose: row.purpose,
    contentType: row.contentType,
    byteSize: row.byteSize,
    durationMs: row.durationMs,
    status: row.readyAt ? "ready" : "pending",
    contentPath: row.readyAt ? "/media/" + row.id + "/content" : null
  };
}

export async function listOwnMedia(pool: Pool, owner: string, before: string | null) {
  const { rows } = await pool.query<Asset>(
    `SELECT ` +
      columns +
      ` FROM winext.media_assets
    WHERE owner_id=$1 AND ready_at IS NOT NULL AND removed_at IS NULL
      AND ($2::uuid IS NULL OR (created_at,id) < (SELECT created_at,id FROM winext.media_assets WHERE id=$2 AND owner_id=$1))
    ORDER BY created_at DESC,id DESC LIMIT 31`,
    [owner, before]
  );
  const page = rows.slice(0, 30);
  return { items: page.map(mediaInfo), nextCursor: rows.length > page.length ? page.at(-1)!.id : null };
}

export async function reserveMedia(pool: Pool, store: MediaStore, user: string, id: string, spec: MediaSpec) {
  return transaction(pool, async (db) => {
    await db.query(
      `INSERT INTO winext.media_assets(id,owner_id,purpose,content_type,byte_size,sha256)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING`,
      [id, user, spec.purpose, spec.contentType, spec.byteSize, spec.sha256]
    );
    const row = await asset(db, id, user);
    if (row.removedAt) throw missing();
    if (
      row.purpose !== spec.purpose ||
      row.contentType !== spec.contentType ||
      row.byteSize !== spec.byteSize ||
      row.sha256 !== spec.sha256
    )
      throw new AuthError(409, "media_id_conflict");
    if (row.readyAt) return { ...mediaInfo(row), upload: null };
    pending(row);
    const expires = new Date(Math.min(Date.now() + 600000, row.uploadUntil.getTime()));
    const upload = store.form
      ? { ...store.form("stage/" + row.objectId, spec, expires), expiresAt: expires }
      : { method: "PUT", path: "/media/" + id + "/upload", expiresAt: row.uploadUntil };
    return { ...mediaInfo(row), upload };
  });
}

let activeTransfers = 0;
async function temporaryMedia<T>(action: (file: string) => Promise<T>) {
  if (activeTransfers >= 2) throw new AuthError(503, "media_busy");
  activeTransfers++;
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), "winext-media-"));
    return await action(join(directory, "upload"));
  } finally {
    try {
      if (directory) await rm(directory, { force: true, recursive: true });
    } finally {
      activeTransfers--;
    }
  }
}

export async function uploadLocal(
  pool: Pool,
  store: MediaStore,
  user: string,
  id: string,
  type: string | undefined,
  length: string | undefined,
  source: () => Readable
) {
  const row = await asset(pool, id, user);
  pending(row);
  if (store.form) throw new AuthError(409, "use_direct_upload");
  if (type !== row.contentType) throw new AuthError(415, "media_type_mismatch");
  if (length !== undefined && Number(length) !== row.byteSize) throw new AuthError(422, "media_size_mismatch");
  await temporaryMedia(async (file) => {
    await spoolMedia(source(), file, row, AbortSignal.timeout(600000));
    await transaction(pool, async (db) => {
      pending(await asset(db, id, user, true));
      await store.write("stage/" + row.objectId, file, row);
    });
  });
}

export async function completeMedia(pool: Pool, config: MediaConfig, user: string, id: string) {
  const row = await asset(pool, id, user);
  if (!row.removedAt && row.readyAt) return mediaInfo(row);
  pending(row);
  return temporaryMedia(async (file) => {
    const source = await config.store.read("stage/" + row.objectId, row.byteSize);
    await spoolMedia(source, file, row, AbortSignal.timeout(600000));
    const durationMs = await inspectMedia(file, row, config.ffmpeg);
    return transaction(pool, async (db) => {
      const current = await asset(db, id, user, true);
      if (!current.removedAt && current.readyAt) return mediaInfo(current);
      pending(current);
      // Only the inspected immutable bytes are promoted. Rollback leaves a known
      // private key on the pending row for safe retry or expiry cleanup.
      await config.store.write("objects/" + row.objectId, file, row);
      const saved = await db.query<Asset>(
        "UPDATE winext.media_assets SET ready_at=clock_timestamp(), duration_ms=$2 WHERE id=$1 RETURNING " + columns,
        [id, durationMs]
      );
      return mediaInfo(saved.rows[0]);
    });
  });
}

export async function readableMedia(pool: Pool, user: string, id: string) {
  return transaction(pool, async (db) => {
    await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const row = await asset(db, id);
    if (row.removedAt) throw missing();
    if (row.owner === user) {
      if (!row.readyAt) pending(row);
      return row;
    }
    if (!row.readyAt) throw missing();
    if (row.purpose === "souvenir" || row.purpose === "challenge_logo") {
      const { rowCount } = await db.query(
        `SELECT 1 FROM winext.personal_challenges c JOIN winext.users u ON u.id=$2
         WHERE (c.logo_id=$1 OR c.souvenir_id=$1) AND c.owner_id=$3 AND c.submitted_at IS NOT NULL
           AND c.reviewed_at IS NULL AND u.role IN ('support_admin','admin') LIMIT 1`,
        [id,user,row.owner]
      );
      if (rowCount) return row;
    }
    if (row.purpose === "exercise_report") {
      const { rowCount } = await db.query(
        `SELECT 1 FROM winext.sport_records r JOIN winext.users u ON u.id=$2
         WHERE r.media_id=$1 AND r.decision IS NULL AND u.role IN ('content_admin','admin')`,
        [id, user],
      );
      if (rowCount) return row;
    }
    if (!row.challengeId) throw missing();
    const context = await db.query(
      `SELECT r.status, u.role IN ('content_admin','admin') AS reviewer, now() AS at,
        c.intro_id=$4 OR c.logo_id=$4 AS preview, c.challenge_id IS NOT NULL AS managed
      FROM winext.public_challenge_reservations r JOIN winext.users u ON u.id=$2
      LEFT JOIN winext.public_challenges c USING(challenge_id)
      WHERE r.challenge_id=$1 AND (r.owner_id=$3 OR c.logo_id=$4) AND r.status<>'rejected'
        AND (c.challenge_id IS NULL OR r.status='pending' OR c.expires_at>now())`,
      [row.challengeId, user, row.owner,id]
    );
    const access = context.rows[0];
    if (!access) throw missing();
    if (access.reviewer && (!access.managed || access.status === "pending")) return row;
    if (
      access.status !== "approved" ||
      !row.releaseFrom ||
      !row.releaseUntil ||
      access.at < row.releaseFrom ||
      access.at >= row.releaseUntil
    )
      throw missing();
    if (!access.preview && (await publicChallengeAccess(db, user, row.challengeId, access.at)).state !== "member") throw missing();
    return row;
  });
}

async function guardPublication(db: PoolClient, id: string | null) {
  if (id && (await db.query("SELECT 1 FROM winext.public_challenges WHERE challenge_id=$1",[id])).rowCount)
    throw new AuthError(409,"content_review_required");
}

export async function submitMedia(pool: Pool, user: string, id: string, challenge: string | null) {
  await transaction(pool, async (db) => {
    const row = await asset(db, id, user, true);
    if (row.removedAt || !row.readyAt) throw missing();
    if (!["challenge_logo", "challenge_intro", "challenge_lesson"].includes(row.purpose))
      throw new AuthError(403, "personal_media");
    await guardPublication(db,row.challengeId);
    await guardPublication(db,challenge);
    if (challenge !== null) {
      if (row.purpose === "challenge_logo" &&
          (await db.query("SELECT 1 FROM winext.personal_challenges WHERE logo_id=$1 LIMIT 1", [id])).rowCount)
        throw new AuthError(409, "media_already_submitted");
      const target = await db.query(
        `SELECT 1 FROM winext.public_challenge_reservations
        WHERE challenge_id=$1 AND owner_id=$2 AND status IN ('pending','approved')
          AND NOT EXISTS(SELECT 1 FROM winext.public_challenges WHERE challenge_id=$1) FOR SHARE`,
        [challenge, user]
      );
      if (!target.rowCount) throw missing();
      if (row.challengeId && row.challengeId !== challenge) throw new AuthError(409, "media_already_submitted");
    }
    if (row.challengeId !== challenge)
      await db.query(
        `UPDATE winext.media_assets
      SET challenge_id=$2, release_from=NULL, release_until=NULL, released_by=NULL WHERE id=$1`,
        [id, challenge]
      );
  });
}

export async function releaseMedia(
  pool: Pool,
  reviewer: string,
  id: string,
  window: { from: Date; until: Date } | null
) {
  await transaction(pool, async (db) => {
    const allowed = await db.query(
      "SELECT 1 FROM winext.users WHERE id=$1 AND role IN ('content_admin','admin') FOR SHARE",
      [reviewer]
    );
    if (!allowed.rowCount) throw new AuthError(403, "forbidden");
    const row = await asset(db, id, undefined, true);
    if (row.removedAt || !row.readyAt || !row.challengeId) throw missing();
    await guardPublication(db,row.challengeId);
    if (window) {
      const { rows } = await db.query(
        `SELECT m.plan FROM winext.public_challenge_reservations r
        CROSS JOIN LATERAL winext.membership_at(r.owner_id,r.submitted_at) m WHERE r.challenge_id=$1
        AND r.owner_id=$2 AND r.status='approved' FOR SHARE OF r`,
        [row.challengeId, row.owner]
      );
      const plan = rows[0]?.plan;
      if (plan !== "pro" && plan !== "plus") throw new AuthError(409, "challenge_not_approved");
      const days = subscriptionCalendarDays(window.from, plan === "plus" ? 12 : 3);
      const { rows: bounds } = await db.query(
        `SELECT (($1::timestamptz AT TIME ZONE 'Asia/Tehran') +
        make_interval(days => $2)) AT TIME ZONE 'Asia/Tehran' AS last`,
        [window.from, days]
      );
      if (window.until <= window.from || window.until > bounds[0].last)
        throw new AuthError(400, "invalid_media_window");
    }
    await db.query("UPDATE winext.media_assets SET release_from=$2,release_until=$3,released_by=$4 WHERE id=$1", [
      id,
      window?.from ?? null,
      window?.until ?? null,
      window ? reviewer : null
    ]);
  });
}

export async function removeMedia(pool: Pool, store: MediaStore, user: string, id: string) {
  await transaction(pool, async (db) => {
    const row = await asset(db, id, user, true);
    if (row.challengeId && (await db.query(`SELECT 1 FROM winext.public_challenges c
      JOIN winext.public_challenge_reservations r USING(challenge_id) WHERE c.challenge_id=$1
      AND (r.status='pending' OR c.changes_requested OR (r.status='approved' AND c.expires_at>now()))`,
      [row.challengeId])).rowCount) throw new AuthError(409,"content_review_required");
    // Deleting either attachment also withdraws the other one from support.
    await db.query(`UPDATE winext.personal_challenges SET
      logo_id=NULLIF(logo_id,$1), souvenir_id=NULLIF(souvenir_id,$1), revision=revision+1,
      submitted_at=NULL,reviewed_at=NULL,reviewed_by=NULL
      WHERE owner_id=$2 AND (logo_id=$1 OR souvenir_id=$1)`, [id,user]);
    await db.query("UPDATE winext.media_assets SET removed_at=COALESCE(removed_at,now()) WHERE id=$1", [id]);
  });
  // Revoke first. A storage outage must not restore access; maintenance resumes erasure.
  await purgeMedia(pool, store, id);
}

export async function purgeMedia(pool: Pool, store: MediaStore, only?: string) {
  for (let i = 0; i < (only ? 1 : 8); i++) {
    const done = await transaction(pool, async (db) => {
      const { rows } = await db.query(
        `SELECT id,object_id,
        (NOT stage_cleaned AND upload_until+interval '1 hour'<=now()) AS clear_stage,
        (NOT blob_cleaned AND (removed_at IS NOT NULL OR (ready_at IS NULL AND upload_until<=now()))) AS clear_blob
        FROM winext.media_assets WHERE ($1::uuid IS NULL OR id=$1) AND
          ((NOT stage_cleaned AND upload_until+interval '1 hour'<=now()) OR
           (NOT blob_cleaned AND (removed_at IS NOT NULL OR (ready_at IS NULL AND upload_until<=now()))))
        ORDER BY upload_until,id LIMIT 1 FOR UPDATE SKIP LOCKED`,
        [only ?? null]
      );
      const row = rows[0];
      if (!row) return false;
      if (row.clear_stage) await store.remove("stage/" + row.object_id);
      if (row.clear_blob) await store.remove("objects/" + row.object_id);
      await db.query(
        `UPDATE winext.media_assets SET stage_cleaned=stage_cleaned OR $2, blob_cleaned=blob_cleaned OR $3,
        removed_at=CASE WHEN $3 THEN COALESCE(removed_at,now()) ELSE removed_at END WHERE id=$1`,
        [row.id, row.clear_stage, row.clear_blob]
      );
      return true;
    });
    if (!done) break;
  }
}
