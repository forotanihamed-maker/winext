import { attachDuelChannel } from "./duel-channel.ts";
import { handleAccess } from "./access-http.ts";
import { handleMembership } from "./membership-http.ts";
import { handleChallenges } from "./challenges-http.ts";
import { handleInbox } from "./inbox-http.ts";
import { handleAchievements } from "./achievements-http.ts";
import { handleAudience } from "./duel-audience.ts";
import { handleBilling } from "./billing-http.ts";
import { handleMedia } from "./media-http.ts";
import { configuredMedia } from "./media-store.ts";
import { configuredGateway } from "./payment-gateway.ts";
import { createServer } from "node:http";
import type { Pool } from "pg";

import { handleDuel, type Authenticate } from "./duel-http.ts";

import { handleAuth, sessionUser } from "./auth-http.ts";
import type { AuthOptions } from "./identity.ts";
import { kavenegarSender } from "./sms.ts";

export function createApi(pool: Pool, customAuthenticate?: Authenticate,
    options: AuthOptions = { otpSecret: process.env.OTP_SECRET,
      sendCode: kavenegarSender(process.env.KAVENEGAR_API_KEY, process.env.KAVENEGAR_TEMPLATE) },
    gateway = configuredGateway(), media = configuredMedia()) {
  const authenticate=customAuthenticate ?? (req=>sessionUser(pool,req));
  // Native img/video requests cannot set the web client's custom header.
  const playbackSession: Authenticate=customAuthenticate ?? (req=>sessionUser(pool,req,true));
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    const path = req.url?.split("?")[0] ?? "";
    if (/^\/(?:(?:admin\/)?fixed-challenges|(?:me|admin)\/personal-challenges|(?:(?:me|admin)\/)?public-challenges)(?:\/|$)/.test(path)) {
      await handleChallenges(req, res, pool, authenticate, path);
      return;
    }
    if (path === "/records" || path.startsWith("/records/") || path === "/companions" || path.startsWith("/companions/")) {
      await handleAchievements(req, res, pool, authenticate, path);
      return;
    }
    if(path==="/me/inbox" || path.startsWith("/me/inbox/")) { await handleInbox(req,res,pool,authenticate,path);return; }
    if(/^\/duels\/[^/]+\/audience(?:\/|$)/.test(path)) { await handleAudience(req,res,pool,authenticate,path);return; }
    if (path === "/me/media" || path.startsWith("/media/")) {
      await handleMedia(req,res,pool,media,authenticate,playbackSession,path);
      return;
    }
    if (path.startsWith("/billing/") || path.startsWith("/admin/billing/")) {
      await handleBilling(req, res, pool, authenticate, gateway, path);
      return;
    }
    if (path === "/me/membership" || path.startsWith("/membership/")) {
      await handleMembership(req, res, pool, authenticate, path);
      return;
    }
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
