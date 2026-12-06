import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { createPool } from "./db.ts";
import { handleAuth } from "./auth-http.ts";

let pool: Pool | undefined;

export function profileEndpoint(path: "/auth/login" | "/me") {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store");
    const password = process.env.WINEXT_PROFILE_TEST_PASSWORD;
    if (!password || password.trim().length < 16 || password.length > 128 || !process.env.DATABASE_URL) {
      res.writeHead(503).end(JSON.stringify({error:"preview_unavailable"}));
      return;
    }
    if (req.headers["x-winext-client"] !== "web" || req.headers.authorization) {
      res.writeHead(403).end(JSON.stringify({error:"web_session_required"}));
      return;
    }
    pool ??= createPool(process.env.DATABASE_URL, {max:3, connectionTimeoutMillis:10000});
    await handleAuth(req, res, pool, {profileTestPassword:password}, path);
  };
}
