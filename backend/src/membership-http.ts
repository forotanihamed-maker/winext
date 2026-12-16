import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import type { Authenticate } from "./duel-http.ts";
import { AuthError } from "./auth-error.ts";
import { readBody } from "./read-body.ts";
import { transaction } from "./transaction.ts";
import { readMembership, serverTime } from "./membership.ts";
import { acceptInvitation, issueInvitation, joinPublicChallenge, publicChallengeAccess,
  reservePublicChallenge, reviewReservation } from "./challenge-membership.ts";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const methods = { summary: "GET", access: "GET", invitation: "PUT", join: "PUT",
  reservation: "PUT", decision: "PUT", accept: "POST" } as const;
type Action = keyof typeof methods;
const challengeRoute = /^\/membership\/public-challenges\/([^/]+)\/(access|join|invitation|reservation|decision)$/;

export async function handleMembership(req: IncomingMessage, res: ServerResponse, pool: Pool,
    authenticate: Authenticate, path: string) {
  const challenge = challengeRoute.exec(path);
  const action = path === "/me/membership" ? "summary" : path === "/membership/invitations/accept"
    ? "accept" : challenge?.[2] as Action | undefined;
  const reply = (status: number, value: unknown) => res.writeHead(status).end(JSON.stringify(value));
  try {
    if (!action) throw new AuthError(404, "not_found");
    if (req.method !== methods[action]) {
      res.setHeader("Allow", methods[action]);
      throw new AuthError(405, "method_not_allowed");
    }
    const user = (await authenticate(req))?.toLowerCase();
    if (!user || !uuid.test(user)) throw new AuthError(401, "unauthenticated");
    const id = challenge?.[1].toLowerCase() ?? "";
    if (challenge && !uuid.test(id)) throw new AuthError(400, "invalid_id");
    if (action === "accept") {
      const {inviteCode} = await readBody(req, ["inviteCode"]);
      if (typeof inviteCode !== "string") throw new AuthError(400, "invalid_invitation");
      reply(200, await transaction(pool, db => acceptInvitation(db, user, inviteCode)));
      return;
    }
    if (action === "decision") {
      const {decision} = await readBody(req, ["decision"]);
      reply(200, await reviewReservation(pool, user, id, decision));
      return;
    }
    if (req.headers["transfer-encoding"] || Number(req.headers["content-length"]) > 0) await readBody(req, []);
    switch (action) {
      case "summary": reply(200, { viewerId:user, ...await readMembership(pool, user, await serverTime(pool)) }); break;
      case "access": reply(200, await transaction(pool, async db => {
        await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
        return publicChallengeAccess(db, user, id, await serverTime(db));
      })); break;
      case "reservation": reply(200, await reservePublicChallenge(pool, user, id)); break;
      case "invitation": reply(200, await issueInvitation(pool, user, id)); break;
      case "join": reply(200, await joinPublicChallenge(pool, user, id)); break;
    }
  } catch (error) {
    if (error instanceof AuthError) reply(error.status, {error: error.message});
    else {
      console.error("Membership operation failed", {action, method: req.method});
      reply(500, {error: "internal_error"});
    }
  }
}
