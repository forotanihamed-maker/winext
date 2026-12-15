import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { roundClock } from "./duel-clock.ts";
import { cancelWaiting, acceptDuel, createDuel, DuelError } from "./duels.ts";
import type { LobbyRules } from "./duels.ts";

export type Authenticate = (request: IncomingMessage) => Promise<string | null>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function readRules(req: IncomingMessage) {
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
    throw new DuelError("json_required");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 4096) { req.resume(); throw new DuelError("body_too_large"); }
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new DuelError("invalid_rules"); }
  if (!body || typeof body !== "object" || Object.keys(body).some(k => !["exercise","roundCount","roundSeconds","listed","scheduledAt"].includes(k))) {
    throw new DuelError("invalid_rules");
  }
  return body as LobbyRules;
}

const statuses: Record<string, number> = {
  round_not_open: 409, invalid_round: 400, round_out_of_order: 409, room_closed: 409, time_passed: 400, invalid_rules: 400, invalid_id: 400, unauthenticated: 401, unknown_actor: 401,
  duel_not_found: 404, duel_id_conflict: 409, self_accept: 409, duel_full: 409,
  body_too_large: 413, json_required: 415,
  duel_creation_not_allowed: 403, duel_quota_reached: 409, opponent_duel_quota_reached: 409,
};

const databaseErrors = new Map([
  ["WX181", "duel_creation_not_allowed"], ["WX182", "duel_quota_reached"],
  ["WX183", "opponent_duel_quota_reached"], ["WX184", "room_closed"],
]);

export async function handleDuel(req: IncomingMessage, res: ServerResponse, pool: Pool, authenticate: Authenticate,
    onChange: (state: Awaited<ReturnType<typeof roundClock>>["state"]) => void) {
  const [path, query] = (req.url ?? "/").split("?",2);
  const clock = /^\/duels\/([^/]+)\/clock(?:\/([1-9]\d{0,2})\/ready)?$/.exec(path);
  const lobby = path === "/duels";
  const match = /^\/duels\/([^/]+)(?:\/(accept|cancel|preview))?$/.exec(path);
  if (!match && !lobby && !clock) { res.writeHead(404).end(JSON.stringify({error:"not_found"})); return; }
  const id = (clock?.[1] ?? match?.[1] ?? "").toLowerCase(), action = match?.[2];
  const allowed = clock ? [clock[2] ? "POST" : "GET"] : lobby || action === "preview" ? ["GET"] : action ? ["POST"] : ["PUT","GET"];
  if (!allowed.includes(req.method ?? "")) { res.writeHead(405,{Allow:allowed.join(", ")}).end(); return; }
  try {
    if (!lobby && !uuid.test(id)) throw new DuelError("invalid_id");
    const actor = (await authenticate(req))?.toLowerCase();
    if (!actor || !uuid.test(actor)) throw new DuelError("unauthenticated");
    if (clock) {
      const {state,changed} = await roundClock(pool,id,actor,clock[2] ? Number(clock[2]) : undefined);
      if (changed) onChange(state);
      res.writeHead(200).end(JSON.stringify(state)); return;
    }
    if (lobby || action === "preview") {
      const exercise = new URLSearchParams(query).get("exercise");
      if (exercise && !["push_up","squat","plank"].includes(exercise)) throw new DuelError("invalid_rules");
      const summary = `SELECT d.id,d.exercise,d.round_count AS "roundCount", d.round_seconds AS "roundSeconds",
        d.scheduled_at AS "scheduledAt", d.listed, u.display_name AS "hostName", g.display_name AS "guestName",
        CASE WHEN d.host_id=$1 THEN 'host' WHEN d.guest_id=$1 THEN 'guest' END AS seat,
        CASE WHEN d.cancelled THEN 'cancelled' WHEN r.duel_id IS NOT NULL THEN 'finished'
          WHEN d.guest_id IS NOT NULL THEN 'paired' WHEN d.scheduled_at<=now() THEN 'expired' ELSE 'waiting' END AS status
        FROM winext.duels d JOIN winext.users u ON u.id=d.host_id LEFT JOIN winext.users g ON g.id=d.guest_id LEFT JOIN winext.duel_results r ON r.duel_id=d.id`;
      if (action === "preview") {
        const {rows} = await pool.query(summary+" WHERE d.id=$2 AND ($1 IN (d.host_id,d.guest_id) OR (d.guest_id IS NULL AND NOT d.cancelled AND (d.scheduled_at IS NULL OR d.scheduled_at>now())))",[actor,id]);
        if (!rows[0]) throw new DuelError("duel_not_found");
        res.writeHead(200).end(JSON.stringify(rows[0])); return;
      }
      const mine = await pool.query(summary+" WHERE $1 IN (d.host_id,d.guest_id) AND NOT d.cancelled AND r.duel_id IS NULL AND (d.guest_id IS NOT NULL OR d.scheduled_at IS NULL OR d.scheduled_at>now()) ORDER BY d.created_at DESC,d.id LIMIT 50",[actor]);
      const open = await pool.query(summary+" WHERE d.listed AND d.guest_id IS NULL AND NOT d.cancelled AND d.host_id<>$1 AND (d.scheduled_at IS NULL OR d.scheduled_at>now()) AND ($2::text IS NULL OR d.exercise=$2) ORDER BY d.created_at DESC,d.id LIMIT 50",[actor,exercise || null]);
      const paired=await pool.query(summary+" WHERE d.listed AND d.guest_id IS NOT NULL AND $1 NOT IN(d.host_id,d.guest_id) AND NOT d.cancelled AND r.duel_id IS NULL AND ($2::text IS NULL OR d.exercise=$2) ORDER BY d.created_at DESC,d.id LIMIT 50",[actor,exercise || null]);
      res.writeHead(200).end(JSON.stringify({mine:mine.rows,open:open.rows,paired:paired.rows})); return;
    }
    if (req.method === "PUT") await createDuel(pool,id,actor,await readRules(req));
    if (action === "accept") await acceptDuel(pool,id,actor);
    if (action === "cancel") await cancelWaiting(pool,id,actor);
    const { rows } = await pool.query(`SELECT d.id, d.exercise, d.scheduled_at AS "scheduledAt", d.listed, CASE WHEN d.host_id=$2 THEN 'host' ELSE 'guest' END AS seat, d.round_count AS "roundCount",
      d.round_seconds AS "roundSeconds", d.host_id AS "hostId", d.guest_id AS "guestId",
      CASE WHEN d.cancelled THEN 'cancelled' WHEN d.guest_id IS NULL AND d.scheduled_at <= now() THEN 'expired' WHEN r.duel_id IS NOT NULL THEN 'finished' WHEN d.guest_id IS NULL THEN 'waiting' ELSE 'paired' END AS status,
      CASE WHEN r.duel_id IS NOT NULL THEN json_build_object('winner',r.winner,'reason',r.reason,
        'rewardPoints',r.reward_points) END AS result,
      COALESCE((SELECT json_agg(json_build_object('host',s.host_score,'guest',s.guest_score) ORDER BY s.round_number)
        FROM winext.duel_rounds s WHERE s.duel_id=d.id),'[]'::json) AS rounds
      FROM winext.duels d LEFT JOIN winext.duel_results r ON r.duel_id=d.id
      WHERE d.id=$1 AND $2 IN (d.host_id, d.guest_id)`, [id, actor]);
    if (!rows[0]) throw new DuelError("duel_not_found");
    res.writeHead(200).end(JSON.stringify(rows[0]));
  } catch (error) {
    const dbCode = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "";
    const code = error instanceof DuelError ? error.code : databaseErrors.get(dbCode) ?? "internal_error";
    if (code === "internal_error") console.error("Duel request failed", { method: req.method, duelId: id });
    res.writeHead(statuses[code] ?? 500).end(JSON.stringify({ error: code }));
  }
}
