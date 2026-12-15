import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { AuthError } from "./auth-error.ts";
import type { Authenticate } from "./duel-http.ts";
import { mediaUuid } from "./media-policy.ts";
import { readBody } from "./read-body.ts";

const events = ["swim", "pushup", "run", "squat", "crunch", "pullup"];
const boards = ["friends", "iran", "world"];
const recordFields = `r.media_id AS id,r.event,r.value,r.decision,r.created_at AS "createdAt",
    r.represents_iran AS iran,r.region,u.display_name AS name`;

function uuid(input: unknown) {
  if (typeof input !== "string" || !mediaUuid.test(input)) throw new AuthError(400, "invalid_id");
  return input.toLowerCase();
}

async function companion(pool: Pool, user: string, id: string) {
  const { rows } = await pool.query(
    `SELECT s.id,s.activity,h.display_name AS host,g.display_name AS guest,
      (s.host_id=$2) AS "isHost",(s.guest_id IS NOT NULL) AS paired,
      (s.created_at + interval '1 day' <= now()) AS expired,m.id AS "photoId"
     FROM winext.companion_sessions s JOIN winext.users h ON h.id=s.host_id
     LEFT JOIN winext.users g ON g.id=s.guest_id
     LEFT JOIN winext.companion_photos p ON p.session_id=s.id AND p.user_id=$2
     LEFT JOIN winext.media_assets m ON m.id=p.media_id AND m.removed_at IS NULL
     WHERE s.id=$1 AND ($2 IN (s.host_id,s.guest_id)
       OR (s.guest_id IS NULL AND s.created_at + interval '1 day' > now()))`,
    [id, user]
  );
  if (!rows[0]) throw new AuthError(404, "companion_unavailable");
  return rows[0];
}

async function companionAction(pool: Pool, req: IncomingMessage, user: string, id: string, action?: string) {
  if (!action && req.method === "GET") return companion(pool, user, id);
  if (req.method !== "PUT") throw new AuthError(405, "method_not_allowed");
  if (!action) {
    const { activity } = await readBody(req, ["activity"]);
    if (activity !== "mind" && activity !== "sport") throw new AuthError(400, "invalid_companion_activity");
    const { rowCount } = await pool.query(
      `INSERT INTO winext.companion_sessions(id,host_id,activity) VALUES($1,$2,$3)
       ON CONFLICT(id) DO UPDATE SET activity=EXCLUDED.activity
       WHERE companion_sessions.host_id=$2 AND companion_sessions.activity=$3 RETURNING id`,
      [id, user, activity]
    );
    if (!rowCount) throw new AuthError(409, "companion_unavailable");
  } else if (action === "accept") {
    const { rowCount } = await pool.query(
      `UPDATE winext.companion_sessions SET guest_id=$2,accepted_at=coalesce(accepted_at,now())
       WHERE id=$1 AND host_id<>$2
       AND (guest_id=$2 OR (guest_id IS NULL AND created_at + interval '1 day' > now())) RETURNING id`,
      [id, user]
    );
    if (!rowCount) throw new AuthError(409, "companion_unavailable");
  } else {
    const { mediaId } = await readBody(req, ["mediaId"]);
    const { rowCount } = await pool.query(
      `INSERT INTO winext.companion_photos(session_id,user_id,media_id)
       SELECT s.id,$2,m.id FROM winext.companion_sessions s JOIN winext.media_assets m ON m.id=$3
       WHERE s.id=$1 AND s.guest_id IS NOT NULL AND $2 IN (s.host_id,s.guest_id)
         AND m.owner_id=$2 AND m.purpose='performance_photo' AND m.ready_at IS NOT NULL AND m.removed_at IS NULL
       ON CONFLICT(session_id,user_id) DO UPDATE SET media_id=EXCLUDED.media_id RETURNING session_id`,
      [id, user, uuid(mediaId)]
    );
    if (!rowCount) throw new AuthError(404, "media_not_available");
  }
  return companion(pool, user, id);
}

async function chooseReviewer(pool: Pool, user: string) {
  const result = await pool.query(
    "SELECT 1 FROM winext.users WHERE id=$1 AND role IN ('content_admin','admin')",
    [user]
  );
  return Boolean(result.rowCount);
}

async function reviewRecord(pool: Pool, req: IncomingMessage, user: string, id: string) {
  const { approved } = await readBody(req, ["approved"]);
  if (typeof approved !== "boolean") throw new AuthError(400, "invalid_record");
  const { rowCount } = await pool.query(
    `UPDATE winext.sport_records r SET reviewer_id=coalesce(reviewer_id,$2),
      reviewed_at=coalesce(reviewed_at,now()),decision=$3
     FROM winext.media_assets m,winext.users a
     WHERE r.media_id=$1 AND m.id=r.media_id AND m.removed_at IS NULL
       AND a.id=$2 AND a.role IN ('content_admin','admin') AND r.user_id<>$2
       AND (r.decision IS NULL OR r.decision=$3) RETURNING r.media_id`,
    [id, user, approved]
  );
  if (!rowCount) throw new AuthError(409, "record_review_unavailable");
  return { approved };
}

async function records(pool: Pool, user: string, query: URLSearchParams) {
  const scope = query.get("scope") ?? "mine";
  if (scope === "mine") {
    const { rows } = await pool.query(
      `SELECT ${recordFields} FROM winext.sport_records r JOIN winext.users u ON u.id=r.user_id
       JOIN winext.media_assets m ON m.id=r.media_id AND m.removed_at IS NULL
       WHERE r.user_id=$1 ORDER BY r.created_at DESC,r.media_id LIMIT 50`,
      [user]
    );
    const best = await pool.query(
      `WITH personal AS (
        SELECT r.event,max(r.value) AS value FROM winext.sport_records r
        JOIN winext.media_assets m ON m.id=r.media_id AND m.removed_at IS NULL
        WHERE r.user_id=$1 AND r.decision GROUP BY r.event
      )
      SELECT p.event,p.value,(1+count(DISTINCT r.user_id))::integer AS rank
      FROM personal p LEFT JOIN (
        SELECT s.event,s.value,s.user_id FROM winext.sport_records s
        JOIN winext.media_assets m ON m.id=s.media_id AND m.removed_at IS NULL
        WHERE s.decision
      ) r ON r.event=p.event AND r.value>p.value
      GROUP BY p.event,p.value ORDER BY rank,p.event LIMIT 1`,
      [user]
    );
    return { items: rows, reviewAllowed: await chooseReviewer(pool, user), own: best.rows[0] ?? null };
  }
  if (scope === "review") {
    if (!(await chooseReviewer(pool, user))) throw new AuthError(403, "forbidden");
    const { rows } = await pool.query(
      `SELECT ${recordFields} FROM winext.sport_records r JOIN winext.users u ON u.id=r.user_id
       JOIN winext.media_assets m ON m.id=r.media_id AND m.removed_at IS NULL
       JOIN winext.users a ON a.id=$1 AND a.role IN ('content_admin','admin')
       WHERE r.decision IS NULL AND r.user_id<>$1 ORDER BY r.created_at,r.media_id LIMIT 50`,
      [user]
    );
    return { items: rows, reviewAllowed: true, own: null };
  }
  const event = query.get("event") ?? "swim";
  if (!boards.includes(scope) || !events.includes(event)) throw new AuthError(400, "invalid_record");
  const { rows } = await pool.query(
    `WITH friends AS (
       SELECT guest_id AS id FROM winext.companion_sessions WHERE host_id=$1 AND guest_id IS NOT NULL
       UNION SELECT host_id FROM winext.companion_sessions WHERE guest_id=$1
       UNION SELECT invitee_id FROM winext.challenge_invite_acceptances WHERE inviter_id=$1
       UNION SELECT inviter_id FROM winext.challenge_invite_acceptances WHERE invitee_id=$1
     ), best AS (
       SELECT DISTINCT ON (r.user_id) r.* FROM winext.sport_records r
       JOIN winext.media_assets m ON m.id=r.media_id AND m.removed_at IS NULL
       WHERE r.event=$2 AND r.decision AND ($3<>'iran' OR r.represents_iran)
         AND ($3<>'friends' OR r.user_id=$1 OR r.user_id IN (SELECT id FROM friends))
       ORDER BY r.user_id,r.value DESC,r.created_at,r.media_id
     ), ranked AS (
       SELECT ${recordFields},r.user_id=$1 AS own,
         rank() OVER(ORDER BY r.value DESC)::integer AS rank,
         row_number() OVER(ORDER BY r.value DESC,r.created_at,r.media_id) AS position
       FROM best r JOIN winext.users u ON u.id=r.user_id
     )
     SELECT rank,own,event,value,decision,"createdAt",iran,region,name FROM ranked
     WHERE own OR position <= 5 ORDER BY position LIMIT 6`,
    [user, event, scope]
  );
  return { items: rows.slice(0, 5), own: rows.find((row) => row.own) ?? null };
}

async function submitRecord(pool: Pool, req: IncomingMessage, user: string, id: string) {
  const { event, value, iran, region } = await readBody(req, ["event", "value", "iran", "region"]);
  if (region != null && (typeof region !== "string" || !/^[\p{L}\p{M} .‌-]{1,40}$/u.test(region.trim())))
    throw new AuthError(400, "invalid_record");
  if (
    typeof event !== "string" ||
    !events.includes(event) ||
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > (event === "run" ? 100000 : 10000) ||
    typeof iran !== "boolean"
  )
    throw new AuthError(400, "invalid_record");
  const { rowCount } = await pool.query(
    `INSERT INTO winext.sport_records(media_id,user_id,event,value,represents_iran,region)
     SELECT m.id,$2,$3,$4,$5,$6 FROM winext.media_assets m WHERE m.id=$1 AND m.owner_id=$2
       AND m.purpose='exercise_report' AND m.content_type LIKE 'video/%' AND m.ready_at IS NOT NULL AND m.removed_at IS NULL
     ON CONFLICT(media_id) DO UPDATE SET event=EXCLUDED.event
     WHERE sport_records.user_id=$2 AND sport_records.event=$3 AND sport_records.value=$4 AND sport_records.represents_iran=$5 AND sport_records.region IS NOT DISTINCT FROM $6
     RETURNING media_id`,
    [id, user, event, value, iran, region?.trim() ?? null]
  );
  if (!rowCount) throw new AuthError(409, "record_media_unavailable");
  return { id };
}

export async function handleAchievements(
  req: IncomingMessage,
  res: ServerResponse,
  pool: Pool,
  auth: Authenticate,
  path: string
) {
  const json = (status: number, data: unknown) => res.writeHead(status).end(JSON.stringify(data));
  try {
    const user = await auth(req);
    if (!user) throw new AuthError(401, "unauthenticated");
    const room = /^\/companions\/([^/]+)(?:\/(accept|photo))?$/.exec(path);
    const record = /^\/records\/([^/]+)(\/review)?$/.exec(path);
    if (path === "/companions" && req.method === "GET") {
      const current = await pool.query(
        `SELECT id FROM winext.companion_sessions
         WHERE (host_id=$1 OR guest_id=$1) AND created_at + interval '1 day' > now()
         ORDER BY created_at DESC LIMIT 1`,
        [user]
      );
      json(200, current.rows.length ? await companion(pool, user, current.rows[0].id) : null);
    } else if (room) json(200, await companionAction(pool, req, user, uuid(room[1]), room[2]));
    else if (path === "/records" && req.method === "GET")
      json(200, await records(pool, user, new URLSearchParams(req.url?.split("?")[1])));
    else if (record && req.method === "PUT") {
      if (record[2] && !(await chooseReviewer(pool, user))) throw new AuthError(403, "forbidden");
      json(200, await (record[2] ? reviewRecord : submitRecord)(pool, req, user, uuid(record[1])));
    } else throw new AuthError(405, "method_not_allowed");
  } catch (error) {
    if (!req.complete) req.resume();
    if (error instanceof AuthError) json(error.status, { error: error.message });
    else {
      console.error("Achievements operation failed", { code: (error as { code?: string }).code });
      json(503, { error: "achievements_unavailable" });
    }
  }
}
