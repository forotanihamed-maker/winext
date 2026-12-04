import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import type { Authenticate } from "./duel-http.ts";
import { AuthError } from "./identity.ts";
import { changeCoachScope, changeRole, coachLookup, readAudit, roles } from "./access.ts";
import { readBody } from "./read-body.ts";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
function userId(raw: string) {
  if (!uuid.test(raw)) throw new AuthError(400,"invalid_id");
  return raw.toLowerCase();
}

export async function handleAccess(req: IncomingMessage, res: ServerResponse, pool: Pool, authenticate: Authenticate) {
  const [path, query] = (req.url ?? "").split("?");
  const role = /^\/admin\/users\/([^/]+)\/role$/.exec(path);
  const scope = /^\/admin\/coaches\/([^/]+)\/users\/([^/]+)$/.exec(path);
  const lookup = /^\/coach\/users\/([^/]+)$/.exec(path);
  const audit = path === "/admin/audit";
  const methods = role ? ["PUT"] : scope ? ["PUT","DELETE"] : lookup || audit ? ["GET"] : [];
  try {
    if (!methods.length) throw new AuthError(404,"not_found");
    if (!methods.includes(req.method ?? "")) {
      res.setHeader("Allow", methods.join(", "));
      throw new AuthError(405,"method_not_allowed");
    }
    const authenticated = await authenticate(req);
    if (!authenticated || !uuid.test(authenticated)) throw new AuthError(401,"unauthenticated");
    const actor = authenticated.toLowerCase();
    if (role) {
      const body = await readBody(req,["role"]);
      const selected = roles.find(r=>r===body.role);
      if (!selected) throw new AuthError(400,"invalid_role");
      await changeRole(pool,actor,userId(role[1]),selected);
    } else if (scope) {
      await changeCoachScope(pool,actor,userId(scope[1]),userId(scope[2]),req.method==="PUT");
    } else if (lookup) {
      const data = await coachLookup(pool,actor,userId(lookup[1]));
      res.writeHead(200).end(JSON.stringify(data));
      return;
    } else {
      const before = new URLSearchParams(query).get("before");
      if (before !== null && (!/^[1-9]\d{0,18}$/.test(before) || BigInt(before)>9223372036854775807n)) {
        throw new AuthError(400,"invalid_cursor");
      }
      const data = await readAudit(pool, actor, before);
      res.writeHead(200).end(JSON.stringify(data));
      return;
    }
    res.writeHead(204).end();
  } catch (error) {
    if (error instanceof AuthError) res.writeHead(error.status).end(JSON.stringify({error:error.message}));
    else {
      console.error("Access operation failed", {method:req.method});
      res.writeHead(500).end(JSON.stringify({error:"internal_error"}));
    }
  }
}
