import { attachDuelChannel } from "./duel-channel.ts";
import { handleAccess } from "./access-http.ts";
import { createServer } from "node:http";
import type { Pool } from "pg";

import { handleDuel, type Authenticate } from "./duel-http.ts";

import { handleAuth, sessionUser } from "./auth-http.ts";
import type { AuthOptions } from "./identity.ts";
import { kavenegarSender } from "./sms.ts";

export function createApi(pool: Pool, authenticate: Authenticate = req => sessionUser(pool, req),
    options: AuthOptions = { otpSecret: process.env.OTP_SECRET,
      sendCode: kavenegarSender(process.env.KAVENEGAR_API_KEY, process.env.KAVENEGAR_TEMPLATE) }) {
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    const path = req.url?.split("?")[0] ?? "";
    if (path.startsWith("/admin/") || path.startsWith("/coach/")) {
      await handleAccess(req, res, pool, authenticate);
      return;
    }
    if (path === "/me" || path.startsWith("/auth/")) {
      await handleAuth(req, res, pool, options, path);
      return;
    }
    if (path !== "/health") {
      await handleDuel(req, res, pool, authenticate, changed);
      return;
    }
    if (req.method !== "GET") {
      res.writeHead(405, { Allow: "GET" }).end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    try {
      await pool.query("SELECT 1");
      res.writeHead(200).end(JSON.stringify({ status: "ok", database: "connected" }));
    } catch {
      res.writeHead(503).end(JSON.stringify({ status: "unavailable", database: "disconnected" }));
    }
  });
  const changed = attachDuelChannel(server,pool,authenticate);
  return server;
}
