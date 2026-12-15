import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { AuthError } from "./auth-error.ts";
import type { Authenticate } from "./duel-http.ts";
import { readBody } from "./read-body.ts";
import { transaction } from "./transaction.ts";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export async function handleAudience(
  req: IncomingMessage,
  res: ServerResponse,
  pool: Pool,
  authenticate: Authenticate,
  path: string
) {
  const [, , id, , action, commentId, ...rest] = path.split("/");
  const validAction =
    (!action && !commentId) ||
    (action === "prediction" && !commentId) ||
    (action === "comments" && uuid.test(commentId ?? ""));
  if (rest.length || !uuid.test(id) || !validAction) {
    res.writeHead(404).end();
    return;
  }
  const method = action ? "PUT" : "GET";
  if (req.method !== method) {
    res.writeHead(405, { Allow: method }).end();
    return;
  }
  try {
    const user = await authenticate(req);
    if (!user) throw new AuthError(401, "unauthenticated");
    const body = action ? await readBody(req, action === "prediction" ? ["choice"] : ["text"]) : {};
    const value = await transaction(pool, async (db) => {
      const {
        rows: [room],
      } = await db.query(
        `SELECT d.host_id,d.guest_id,d.exercise,d.round_count AS "roundCount",d.round_seconds AS "roundSeconds",
        d.scheduled_at AS "scheduledAt",h.display_name AS "hostName",g.display_name AS "guestName",
        CASE WHEN d.host_id=$2 THEN 'host' WHEN d.guest_id=$2 THEN 'guest' END AS seat,r.duel_id IS NOT NULL AS finished
        FROM winext.duels d JOIN winext.users h ON h.id=d.host_id JOIN winext.users g ON g.id=d.guest_id
        LEFT JOIN winext.duel_results r ON r.duel_id=d.id WHERE d.id=$1 AND NOT d.cancelled
        AND (d.listed OR $2 IN (d.host_id,d.guest_id)) FOR SHARE OF d`,
        [id, user]
      );
      if (!room) throw new AuthError(404, "duel_not_found");
      if (action === "prediction") {
        if (room.finished) throw new AuthError(409, "room_closed");
        if (!["host", "guest", "close"].includes(String(body.choice))) throw new AuthError(400, "invalid_choice");
        await db.query(
          `INSERT INTO winext.duel_predictions(duel_id,actor_id,choice) VALUES ($1,$2,$3)
          ON CONFLICT(duel_id,actor_id) DO UPDATE SET choice=excluded.choice`,
          [id, user, body.choice]
        );
        return { ok: true };
      }
      if (action === "comments") {
        if (
          typeof body.text !== "string" ||
          !body.text.trim() ||
          body.text.length > 500 ||
          body.text.includes("\0")
        )
          throw new AuthError(400, "invalid_comment");
        const saved = await db.query(
          `INSERT INTO winext.duel_comments(id,duel_id,author_id,body) VALUES($1,$2,$3,$4)
          ON CONFLICT(id) DO NOTHING`,
          [commentId, id, user, body.text.trim()]
        );
        if (!saved.rowCount) {
          const same = await db.query(
            "SELECT 1 FROM winext.duel_comments WHERE id=$1 AND duel_id=$2 AND author_id=$3 AND body=$4",
            [commentId, id, user, body.text.trim()]
          );
          if (!same.rowCount) throw new AuthError(409, "comment_conflict");
        }
        return { ok: true };
      }
      const history = async (person: string) =>
        (
          await db.query(
            `SELECT d.exercise,r.finalized_at AS "at",CASE WHEN r.winner IS NULL THEN 'draw'
        WHEN (r.winner='host' AND d.host_id=$1) OR (r.winner='guest' AND d.guest_id=$1) THEN 'win' ELSE 'loss' END AS result
        FROM winext.duels d JOIN winext.duel_results r ON r.duel_id=d.id WHERE $1 IN(d.host_id,d.guest_id)
        AND (d.listed OR $2 IN(d.host_id,d.guest_id)) AND d.id<>$3 ORDER BY r.finalized_at DESC,d.id LIMIT 5`,
            [person, user, id]
          )
        ).rows;
      const comments = await db.query(
        `SELECT c.id,c.body AS text,c.created_at AS "at",u.display_name AS name FROM winext.duel_comments c
        JOIN winext.users u ON u.id=c.author_id WHERE c.duel_id=$1 ORDER BY c.created_at DESC,c.id LIMIT 40`,
        [id]
      );
      const prediction = await db.query(
        "SELECT choice FROM winext.duel_predictions WHERE duel_id=$1 AND actor_id=$2",
        [id, user]
      );
      const { host_id, guest_id, ...publicRoom } = room;
      return {
        ...publicRoom,
        history: { host: await history(host_id), guest: await history(guest_id) },
        comments: comments.rows,
        prediction: prediction.rows[0]?.choice ?? null,
      };
    });
    res.writeHead(200).end(JSON.stringify(value));
  } catch (e) {
    if (e instanceof AuthError) res.writeHead(e.status).end(JSON.stringify({ error: e.message }));
    else {
      console.error("Duel audience operation failed", { method, action });
      res.writeHead(500).end(JSON.stringify({ error: "internal_error" }));
    }
  }
}
