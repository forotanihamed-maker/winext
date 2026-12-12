import { createHash, createHmac, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { transaction } from "./transaction.ts";
import type { SendCode } from "./sms.ts";
import { AuthError } from "./auth-error.ts";
import { acceptInvitation, invitationCode } from "./challenge-membership.ts";
export { AuthError } from "./auth-error.ts";
export type AuthOptions = { otpSecret?: string; sendCode?: SendCode; profileTestPassword?: string };
export const sha256 = (value: string) => createHash("sha256").update(value).digest();

export function asciiDigits(value: string) {
  return value.replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0))
    .replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660));
}

export function normalizePhone(value: unknown) {
  if (typeof value !== "string" || value.length > 40) throw new AuthError(400,"invalid_phone");
  const phone = asciiDigits(value.trim()).replace(/[ -]/g,"")
    .replace(/^(?:0098|0)(?=9)/,"+98");
  if (!/^\+989[0-9]{9}$/.test(phone)) throw new AuthError(400,"invalid_phone");
  return phone;
}

async function limit(pool: Pool, prefix: string, subject: string, max: number) {
  const key = prefix + ":" + sha256(subject).toString("hex");
  const result = await pool.query(`INSERT INTO winext.auth_limits AS l VALUES ($1,1,now()+interval '15 minutes')
    ON CONFLICT (key) DO UPDATE SET hits=CASE WHEN l.resets_at<=now() THEN 1 ELSE l.hits+1 END,
    resets_at=CASE WHEN l.resets_at<=now() THEN excluded.resets_at ELSE l.resets_at END
    WHERE l.resets_at<=now() OR l.hits<$2 RETURNING hits`,[key,max]);
  if (!result.rowCount) throw new AuthError(429,"rate_limited");
}

function mac(secret: string, id: string, code: string) {
  return createHmac("sha256",secret).update(id + ":" + code).digest();
}

export async function requestCode(pool: Pool, options: AuthOptions, phone: string, ip: string) {
  const {otpSecret,sendCode} = options;
  if (!otpSecret || Buffer.byteLength(otpSecret)<32 || !sendCode) throw new AuthError(503,"sms_unavailable");
  await limit(pool,"sms-ip",ip,20);
  await limit(pool,"sms-phone",phone,5);
  const id = randomUUID();
  const code = String(randomInt(1000000)).padStart(6,"0");
  const result = await pool.query(`INSERT INTO winext.otp_challenges AS c
    (phone,id,code_mac,attempts_left,expires_at,resend_after)
    VALUES ($1,$2,$3,5,now()+interval '2 minutes',now()+interval '60 seconds')
    ON CONFLICT (phone) DO UPDATE SET id=excluded.id, code_mac=excluded.code_mac,
    attempts_left=5, delivered=false, expires_at=excluded.expires_at, resend_after=excluded.resend_after
    WHERE c.resend_after<=now() RETURNING id`,[phone,id,mac(otpSecret,id,code)]);
  if (!result.rowCount) throw new AuthError(429,"rate_limited");
  try { await sendCode(phone,code); }
  catch { throw new AuthError(503,"sms_unavailable"); }
  await pool.query("UPDATE winext.otp_challenges SET delivered=true WHERE id=$1",[id]);
  return {challengeId:id, expiresInSeconds:120};
}

async function issueSession(db: PoolClient, userId: string, verifiedPhone: boolean) {
  const token = randomBytes(32).toString("base64url");
  const {rows} = await db.query(`INSERT INTO winext.sessions (token_hash,user_id,expires_at,password_change_until)
    VALUES ($1,$2,now()+interval '7 days',CASE WHEN $3 THEN now()+interval '5 minutes' END)
    RETURNING expires_at AS "expiresAt"`,[sha256(token),userId,verifiedPhone]);
  return {userId,token,expiresAt:rows[0].expiresAt};
}

export async function verifyCode(pool: Pool, secret: string | undefined, id: string, code: string,
    birthDate: string | null, inviteCode: string | null) {
  if (!secret || Buffer.byteLength(secret)<32) throw new AuthError(503,"sms_unavailable");
  const session = await transaction(pool,async db => {
    const {rows} = await db.query(`SELECT phone,code_mac FROM winext.otp_challenges
      WHERE id=$1 AND delivered AND expires_at>clock_timestamp() AND attempts_left>0 FOR UPDATE`,[id]);
    const challenge = rows[0];
    if (!challenge) return null;
    if (!timingSafeEqual(mac(secret,id.toLowerCase(),code),challenge.code_mac)) {
      await db.query("UPDATE winext.otp_challenges SET attempts_left=attempts_left-1 WHERE id=$1",[id]);
      return null;
    }
    // Preserve the resend cooldown after successful use.
    await db.query("UPDATE winext.otp_challenges SET attempts_left=0 WHERE id=$1",[id]);
    const user = await db.query(`INSERT INTO winext.users(phone,birth_date,signup_invite_code)
      VALUES ($1,$2,$3) ON CONFLICT (phone) DO UPDATE SET phone=excluded.phone RETURNING id`,
      [challenge.phone,birthDate,inviteCode]);
    if (inviteCode && invitationCode.test(inviteCode)) {
      await acceptInvitation(db, user.rows[0].id, inviteCode);
    }
    return issueSession(db,user.rows[0].id,true);
  });
  if (!session) throw new AuthError(401,"invalid_code");
  return session;
}

// This ordinary account belongs only to the dedicated profile-test database.
export const profileTestUserId = "fe960690-e5c8-4437-90b2-a68103e1aa24";

export async function loginProfileTester(pool: Pool, supplied: string, expected: string, ip: string) {
  await limit(pool,"profile-test-ip",ip,30);
  if (!timingSafeEqual(sha256(supplied),sha256(expected))) throw new AuthError(401,"invalid_credentials");
  return transaction(pool, async db => {
    await db.query("INSERT INTO winext.users(id) VALUES ($1) ON CONFLICT (id) DO NOTHING",[profileTestUserId]);
    const account = await db.query("SELECT id FROM winext.users WHERE id=$1 AND role='user' AND phone IS NULL FOR UPDATE",[profileTestUserId]);
    if (!account.rowCount) throw new AuthError(409,"test_account_conflict");
    return issueSession(db,profileTestUserId,false);
  });
}

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve,reject) => scrypt(password,salt,64,
    {N:32768,r:8,p:1,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key)));
}

export async function passwordLogin(pool: Pool, phone: string, password: string, ip: string) {
  await limit(pool,"password-ip",ip,30);
  await limit(pool,"password-phone",phone,8);
  const {rows} = await pool.query("SELECT id,password_hash FROM winext.users WHERE phone=$1",[phone]);
  const user = rows[0];
  const [salt,hash] = (user?.password_hash ?? "").split(":");
  const actual = await derive(password,salt || "winext-dummy-salt");
  if (!hash || !timingSafeEqual(actual,Buffer.from(hash,"hex"))) throw new AuthError(401,"invalid_credentials");
  return transaction(pool, async db => {
    const match = await db.query("SELECT id FROM winext.users WHERE id=$1 AND password_hash=$2 FOR UPDATE",[user.id,user.password_hash]);
    if (!match.rowCount) throw new AuthError(401,"invalid_credentials");
    return issueSession(db,user.id,false);
  });
}

export async function setPassword(pool: Pool, token: string, password: string) {
  const tokenHash = sha256(token);
  const grant = await pool.query(`SELECT user_id FROM winext.sessions WHERE token_hash=$1
    AND expires_at>now() AND password_change_until>now()`,[tokenHash]);
  if (!grant.rowCount) throw new AuthError(403,"fresh_otp_required");
  const userId = grant.rows[0].user_id;
  const salt = randomBytes(16).toString("hex");
  const hash = (await derive(password,salt)).toString("hex");
  await transaction(pool, async db => {
    await db.query("SELECT id FROM winext.users WHERE id=$1 FOR UPDATE",[userId]);
    const consumed = await db.query(`UPDATE winext.sessions SET password_change_until=NULL
      WHERE token_hash=$1 AND expires_at>now() AND password_change_until>now()`,[tokenHash]);
    if (!consumed.rowCount) throw new AuthError(403,"fresh_otp_required");
    await db.query("UPDATE winext.users SET password_hash=$2 WHERE id=$1",[userId,salt+":"+hash]);
    await db.query("DELETE FROM winext.sessions WHERE user_id=$1 AND token_hash<>$2",[userId,tokenHash]);
  });
}
