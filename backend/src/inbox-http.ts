import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { AuthError } from "./auth-error.ts";
import type { Authenticate } from "./duel-http.ts";
import { readBody } from "./read-body.ts";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export async function handleInbox(
  req: IncomingMessage,
  res: ServerResponse,
  pool: Pool,
  authenticate: Authenticate,
  path: string
) {
  const methods: Record<string, string> = {
    "/me/inbox": "GET",
    "/me/inbox/people": "GET",
    "/me/inbox/read": "POST",
    "/me/inbox/energy": "POST",
  };
  const method = methods[path];
  if (!method) {
    res.writeHead(404).end();
    return;
  }
  if (req.method !== method) {
    res.writeHead(405, { Allow: method }).end();
    return;
  }
  const reply = (status: number, value: unknown) => res.writeHead(status).end(JSON.stringify(value));
  try {
    const user = await authenticate(req);
    if (!user) throw new AuthError(401, "unauthenticated");
    if (path === "/me/inbox") {
      const { rows } = await pool.query(
        `SELECT e.id,e.kind,e.source_id AS "sourceId",u.display_name AS "actorName",e.created_at AS "createdAt", e.read_at IS NOT NULL AS "seen"
        FROM winext.inbox_events e LEFT JOIN winext.users u ON u.id=e.actor_id WHERE e.recipient_id=$1 ORDER BY e.created_at DESC,e.id LIMIT 75`,
        [user]
      );
      reply(200, { items: rows });
      return;
    }
    if (path.endsWith("/people")) {
      const q = new URL(req.url!, "http://localhost").searchParams.get("q")?.trim() ?? "";
      if (q.length < 2 || q.length > 80 || q.includes("\0")) throw new AuthError(400, "invalid_search");
      const { rows } = await pool.query(
        `SELECT id,display_name AS "name" FROM winext.users WHERE id<>$1 AND display_name IS NOT NULL AND
        (id::text=lower($2) OR strpos(lower(display_name),lower($2))>0) ORDER BY display_name,id LIMIT 12`,
        [user, q]
      );
      reply(200, { people: rows });
      return;
    }
    if (path.endsWith("/read")) {
      const { ids } = await readBody(req, ["ids"]);
      if (!Array.isArray(ids) || ids.length > 75 || !ids.every((id) => typeof id === "string" && uuid.test(id)))
        throw new AuthError(400, "invalid_ids");
      await pool.query(
        "UPDATE winext.inbox_events SET read_at=now() WHERE recipient_id=$1 AND id=ANY($2::uuid[]) AND read_at IS NULL",
        [user, ids]
      );
    } else {
      const { recipient } = await readBody(req, ["recipient"]);
      if (
        typeof recipient !== "string" ||
        !uuid.test(recipient) ||
        recipient.toLowerCase() === user.toLowerCase()
      )
        throw new AuthError(400, "invalid_recipient");
      const { rows } = await pool.query(
        `WITH target AS (SELECT id FROM winext.users WHERE id=$2 AND display_name IS NOT NULL),
        sent AS (INSERT INTO winext.inbox_events(recipient_id,actor_id,kind) SELECT id,$1,'energy' FROM target ON CONFLICT DO NOTHING)
        SELECT id FROM target`,
        [user, recipient]
      );
      if (!rows.length) throw new AuthError(404, "user_not_found");
    }
    reply(200, { ok: true });
  } catch (e) {
    if (e instanceof AuthError) reply(e.status, { error: e.message });
    else {
      console.error("Inbox operation failed", { path, method });
      reply(500, { error: "internal_error" });
    }
  }
}
