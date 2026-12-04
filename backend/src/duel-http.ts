import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { acceptDuel, createDuel, DuelError } from "./duels.ts";
import type { Rules } from "./duels.ts";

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
  if (!body || typeof body !== "object" || Object.keys(body).some(k => !["exercise","roundCount","roundSeconds"].includes(k))) {
    throw new DuelError("invalid_rules");
  }
  return body as Rules;
}

const statuses: Record<string, number> = {
  invalid_rules: 400, invalid_id: 400, unauthenticated: 401, unknown_actor: 401,
  duel_not_found: 404, duel_id_conflict: 409, self_accept: 409, duel_full: 409,
  body_too_large: 413, json_required: 415,
};

export async function handleDuel(req: IncomingMessage, res: ServerResponse, pool: Pool, authenticate: Authenticate) {
  const match = /^\/duels\/([^/]+)(\/accept)?$/.exec((req.url ?? "").split("?")[0]);
  if (!match) { res.writeHead(404).end(JSON.stringify({ error: "not_found" })); return; }
  const id = match[1].toLowerCase();
  const accepting = Boolean(match[2]);
  const allowed = accepting ? ["POST"] : ["PUT", "GET"];
  if (!allowed.includes(req.method ?? "")) {
    res.writeHead(405, { Allow: allowed.join(", ") }).end(JSON.stringify({ error: "method_not_allowed" }));
    return;
  }
  try {
    if (!uuid.test(id)) throw new DuelError("invalid_id");
    const actor = (await authenticate(req))?.toLowerCase();
    if (!actor || !uuid.test(actor)) throw new DuelError("unauthenticated");
    if (req.method === "PUT") await createDuel(pool, id, actor, await readRules(req));
    if (accepting) await acceptDuel(pool, id, actor);
    const { rows } = await pool.query(`SELECT d.id, d.exercise, d.round_count AS "roundCount",
      d.round_seconds AS "roundSeconds", d.host_id AS "hostId", d.guest_id AS "guestId",
      CASE WHEN r.duel_id IS NOT NULL THEN 'finished' WHEN d.guest_id IS NULL THEN 'waiting' ELSE 'paired' END AS status,
      CASE WHEN r.duel_id IS NOT NULL THEN json_build_object('winner',r.winner,'reason',r.reason,
        'rewardPoints',r.reward_points) END AS result,
      COALESCE((SELECT json_agg(json_build_object('host',s.host_score,'guest',s.guest_score) ORDER BY s.round_number)
        FROM winext.duel_rounds s WHERE s.duel_id=d.id),'[]'::json) AS rounds
      FROM winext.duels d LEFT JOIN winext.duel_results r ON r.duel_id=d.id
      WHERE d.id=$1 AND $2 IN (d.host_id, d.guest_id)`, [id, actor]);
    if (!rows[0]) throw new DuelError("duel_not_found");
    res.writeHead(200).end(JSON.stringify(rows[0]));
  } catch (error) {
    const code = error instanceof DuelError ? error.code : "internal_error";
    if (code === "internal_error") console.error("Duel request failed", { method: req.method, duelId: id });
    res.writeHead(statuses[code] ?? 500).end(JSON.stringify({ error: code }));
  }
}
