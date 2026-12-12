import { readBody } from "./read-body.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { AuthError, asciiDigits, normalizePhone, loginProfileTester, profileTestUserId, passwordLogin, requestCode, setPassword, sha256, verifyCode } from "./identity.ts";
import type { AuthOptions } from "./identity.ts";

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const profileColumns = 'id, phone, role, display_name AS "displayName", birth_date::text AS "birthDate", (password_hash IS NOT NULL) AS "hasPassword", translate(encode(avatar_jpeg, \'base64\'), chr(10), \'\') AS "avatarJpeg"';

function bearer(req: IncomingMessage, allowPlaybackCookie=false) {
  const apiToken = /^Bearer ([\w-]{43})$/i.exec(req.headers.authorization ?? "")?.[1];
  if (apiToken || (!allowPlaybackCookie && req.headers["x-winext-client"] !== "web")) return apiToken;
  return /(?:^|;\s*)__Secure-winext_session=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? "")?.[1];
}

export async function sessionUser(pool: Pool, req: IncomingMessage, allowPlaybackCookie=false) {
  const token = bearer(req,allowPlaybackCookie);
  if (!token) return null;
  const {rows} = await pool.query("SELECT user_id FROM winext.sessions WHERE token_hash=$1 AND expires_at>now()", [sha256(token)]);
  return rows[0]?.user_id as string | undefined ?? null;
}

function field(value: unknown, min: number, max: number) {
  if (typeof value !== "string" || value.length<min || value.length>max || value.includes("\0")) {
    throw new AuthError(400,"invalid_field");
  }
  return value;
}

function avatarBytes(value: unknown) {
  if (typeof value !== "string" || value.length > 65536 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new AuthError(400,"invalid_avatar");
  }
  const bytes = Buffer.from(value,"base64");
  if (bytes.length < 4 || bytes.length > 49152 || bytes.toString("base64") !== value ||
      bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length-2) !== 0xffd9) {
    throw new AuthError(400,"invalid_avatar");
  }
  return bytes;
}

function birthDate(value: unknown) {
  if (value == null) return null;
  const date = field(value,10,10);
  const parsed = new Date(date+"T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "0001-01-01" || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0,10)!==date || parsed.getTime()>Date.now()) throw new AuthError(400,"invalid_birth_date");
  return date;
}

const methods: Record<string,string[]> = {
  "/auth/otp/request":["POST"], "/auth/otp/verify":["POST"], "/auth/login":["POST"],
  "/auth/password":["PUT"], "/auth/logout":["POST"], "/me":["GET","PATCH"],
};

export async function handleAuth(req: IncomingMessage, res: ServerResponse, pool: Pool, options: AuthOptions, path: string) {
  const allowed = methods[path];
  if (!allowed) { res.writeHead(404).end(JSON.stringify({error:"not_found"})); return; }
  if (!allowed.includes(req.method ?? "")) {
    res.writeHead(405,{Allow:allowed.join(", ")}).end(JSON.stringify({error:"method_not_allowed"})); return;
  }
  const reply = (status: number, value: unknown) => res.writeHead(status).end(JSON.stringify(value));
  function respondSession(session: {userId:string; token:string; expiresAt:Date}) {
    if (req.headers["x-winext-client"] !== "web") return reply(200,session);
    res.setHeader("Set-Cookie", `__Secure-winext_session=${session.token}; Path=/api; HttpOnly; Secure; SameSite=Strict; Expires=${session.expiresAt.toUTCString()}`);
    reply(200,{userId:session.userId,expiresAt:session.expiresAt});
  }
  try {
    const ip = req.socket.remoteAddress ?? "unknown";
    if (path === "/auth/otp/request") {
      const data = await readBody(req,["phone"]);
      reply(202,await requestCode(pool,options,normalizePhone(data.phone),ip));
    } else if (path === "/auth/otp/verify") {
      const data = await readBody(req,["challengeId","code","birthDate","inviteCode"]);
      const id = field(data.challengeId,36,36);
      const code = asciiDigits(field(data.code,6,6));
      if (!uuid.test(id) || !/^\d{6}$/.test(code)) throw new AuthError(400,"invalid_verification");
      respondSession(await verifyCode(pool,options.otpSecret,id,code,birthDate(data.birthDate),
        data.inviteCode == null ? null : field(data.inviteCode,1,64)));
    } else if (path === "/auth/login") {
      if (options.profileTestPassword) {
        const data = await readBody(req,["password"]);
        respondSession(await loginProfileTester(pool,field(data.password,1,128),options.profileTestPassword,ip));
        return;
      }
      const data = await readBody(req,["phone","password"]);
      respondSession(await passwordLogin(pool,normalizePhone(data.phone),field(data.password,1,128),ip));
    } else {
      const actor = await sessionUser(pool,req);
      const token = bearer(req);
      if (!actor || !token || (options.profileTestPassword && actor !== profileTestUserId)) throw new AuthError(401,"unauthenticated");
      if (path === "/auth/logout") {
        await pool.query("DELETE FROM winext.sessions WHERE token_hash=$1",[sha256(token)]);
        if (req.headers["x-winext-client"] === "web") res.setHeader("Set-Cookie","__Secure-winext_session=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0");
        res.writeHead(204).end();
      } else if (path === "/auth/password") {
        const data = await readBody(req,["password"]);
        await setPassword(pool,token,field(data.password,12,128));
        res.writeHead(204).end();
      } else if (req.method === "GET") {
        const {rows} = await pool.query(`SELECT ${profileColumns} FROM winext.users WHERE id=$1`,[actor]);
        reply(200,rows[0]);
      } else {
        const data = await readBody(req,["displayName","birthDate","avatarJpeg"], 68 * 1024);
        if (Object.keys(data).length===0) throw new AuthError(400,"invalid_fields");
        const name = data.displayName == null ? null : field(typeof data.displayName==="string" ? data.displayName.trim() : data.displayName,1,80);
        const {rows} = await pool.query(`UPDATE winext.users SET display_name=CASE WHEN $2 THEN $3 ELSE display_name END,
          birth_date=CASE WHEN $4 THEN $5::date ELSE birth_date END,
          avatar_jpeg=COALESCE($6::bytea, avatar_jpeg) WHERE id=$1 RETURNING ${profileColumns}`,
          [actor,"displayName" in data,name,"birthDate" in data,birthDate(data.birthDate),"avatarJpeg" in data ? avatarBytes(data.avatarJpeg) : null]);
        reply(200,rows[0]);
      }
    }
  } catch (error) {
    if (error instanceof AuthError) reply(error.status,{error:error.message});
    else { console.error("Authentication request failed",{path}); reply(500,{error:"internal_error"}); }
  }
}
