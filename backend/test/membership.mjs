import assert from "node:assert/strict";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { createPool } from "../src/db.ts";
import { createApi } from "../src/server.ts";
import { migrate } from "../src/migrate.ts";
import { transaction } from "../src/transaction.ts";
import { sha256 } from "../src/identity.ts";
import { recordPaidPeriod, readMembership } from "../src/membership.ts";
import { quotaPeriod, challengeAccess } from "../src/membership-policy.ts";

const day = 86400000;
const pathFor = (id, action) => "/membership/public-challenges/" + id + "/" + action;
const duelRules = {exercise: "squat", roundCount: 1, roundSeconds: 60};

async function fixture(t) {
  assert.ok(process.env.TEST_DATABASE_URL, "Use a dedicated test database");
  const pool = createPool(process.env.TEST_DATABASE_URL);
  const ids = [], phones = [], sms = new Map();
  await migrate(pool);
  const server = createApi(pool, undefined, {otpSecret: randomBytes(32).toString("hex"),
    sendCode: async (number, code) => { sms.set(number, code); }}).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    try {
      await new Promise(resolve => server.close(resolve));
      await pool.query("DELETE FROM winext.duels WHERE host_id=ANY($1::uuid[])", [ids]);
      await pool.query("DELETE FROM winext.public_challenge_reservations WHERE owner_id=ANY($1::uuid[])", [ids]);
      await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[]) OR phone=ANY($2::text[])", [ids, phones]);
      await pool.query("DELETE FROM winext.otp_challenges WHERE phone=ANY($1::text[])", [phones]);
      await pool.query("DELETE FROM winext.auth_limits WHERE key=ANY($1::text[])",
        [phones.map(phone => "sms-phone:" + sha256(phone).toString("hex"))]);
    } finally { await pool.end(); }
  });
  async function account({age = 0, role = "user"} = {}) {
    const id = randomUUID(), token = randomBytes(32).toString("base64url");
    ids.push(id);
    await pool.query(`INSERT INTO winext.users(id,role,created_at) VALUES ($1,$2,now()-$3::int*interval '1 day')`,
      [id, role, age]);
    await pool.query(`INSERT INTO winext.sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 day')`,
      [sha256(token), id]);
    return {id, token};
  }
  async function api(actor, path, method = "GET", data, headers = {}) {
    const response = await fetch("http://127.0.0.1:" + server.address().port + path, { method,
      headers: { ...(actor && {authorization:"Bearer " + actor.token}), ...(data && {"content-type":"application/json"}), ...headers },
      body: data === undefined ? undefined : JSON.stringify(data) });
    return {status: response.status, body: await response.json()};
  }
  async function grant(actor, plan = "pro", grantId = randomUUID(), now = Date.now()) {
    const period = {plan, startsAt:new Date(now - day), endsAt:new Date(now + 60 * day)};
    await transaction(pool, db => recordPaidPeriod(db, grantId, actor.id, period));
    return {id:grantId, period};
  }
  async function approvedChallenge(owner, reviewer) {
    const id = randomUUID();
    assert.equal((await api(owner, pathFor(id, "reservation"), "PUT")).status, 200);
    assert.equal((await api(reviewer, pathFor(id, "decision"), "PUT", {decision:"approved"})).status, 200);
    return id;
  }
  return {pool, ids, phones, sms, account, api, grant, approvedChallenge};
}

test("trial, paid expiry and the Tehran civil day and Persian month have exact boundaries", async t => {
  const {pool, account} = await fixture(t);
  const user = await account();
  const start = new Date("2025-03-13T20:30:00Z");
  const before = new Date("2025-03-20T20:29:59.999Z");
  const boundary = new Date("2025-03-20T20:30:00Z");
  assert.deepEqual(quotaPeriod(before), {day:"2025-03-20",month:140312});
  assert.deepEqual(quotaPeriod(boundary), {day:"2025-03-21",month:140401});
  await pool.query("UPDATE winext.users SET created_at=$2 WHERE id=$1", [user.id, start]);
  assert.equal((await readMembership(pool, user.id, before)).plan, "trial");
  assert.equal((await readMembership(pool, user.id, boundary)).plan, "basic");
  await transaction(pool, db => recordPaidPeriod(db, randomUUID(), user.id, {plan:"pro", startsAt:start, endsAt:boundary}));
  assert.equal((await readMembership(pool, user.id, before)).plan, "pro");
  assert.equal((await readMembership(pool, user.id, boundary)).plan, "basic");
  assert.equal(challengeAccess("basic", before, boundary, 3), "history_only");
  assert.equal(challengeAccess("basic", boundary, boundary, 3), "member");
});

test("real account sessions, grants, monthly reservations, privileged review and rejection credit", async t => {
  const {pool, account, api, grant} = await fixture(t);
  const user = await account({age:40, role:"coach"}), reviewer = await account({role:"content_admin"});
  const other = await account(), demo = await account({age:20});
  assert.equal((await api(null, "/me/membership")).status, 401);
  const initial = await api(user, "/me/membership");
  assert.equal(initial.body.plan, "basic");
  assert.equal(initial.body.quotas.duels.remaining, 2);
  assert.equal(initial.body.publicChallengeRetentionMonths, 0);
  assert.equal(initial.body.permissions.subscriptionReminders, false);
  const browser = await api(null, "/me/membership", "GET", undefined,
    {"x-winext-client":"web", cookie:"__Secure-winext_session="+other.token});
  assert.equal(browser.body.plan, "trial");
  assert.equal(browser.body.quotas.duels.limit, null);
  assert.equal(browser.body.permissions.createPublicChallenge, false);
  assert.equal((await api(user, "/me/membership", "PUT", {plan:"plus"})).status, 405);
  assert.equal((await api(user, pathFor(randomUUID(), "reservation"), "PUT")).body.error, "paid_plan_required");
  const firstGrant = await grant(user);
  assert.equal((await api(user,"/me/membership")).body.publicChallengeRetentionMonths, 3);
  await transaction(pool, db => recordPaidPeriod(db, firstGrant.id, user.id, firstGrant.period));
  await assert.rejects(transaction(pool, db => recordPaidPeriod(db, firstGrant.id, user.id, {...firstGrant.period, plan:"plus"})),
    {message:"subscription_period_conflict"});
  const future = day * 90 + Date.now();
  await grant(demo, "plus", randomUUID(), future);
  assert.equal((await api(demo, "/me/membership")).body.plan, "basic");
  assert.equal((await readMembership(pool, demo.id, new Date(future))).plan, "plus");
  const ids = Array.from({length:3}, () => randomUUID());
  const reservations = await Promise.all(ids.map(id => api(user, pathFor(id,"reservation"), "PUT")));
  assert.deepEqual(reservations.map(r=>r.status).sort(), [200,200,409]);
  const held = reservations.find(r=>r.status===200).body.challengeId;
  const denied = ids[reservations.findIndex(r=>r.status===409)];
  assert.equal(reservations.find(r=>r.status===409).body.error, "public_challenge_quota_reached");
  assert.equal((await api(user, pathFor(held,"reservation"), "PUT")).status, 200);
  assert.equal((await api(other, pathFor(held,"reservation"), "PUT")).status, 409);
  assert.equal((await api(user, pathFor(held,"access"))).status, 404);
  assert.equal((await api(user, pathFor(held,"decision"), "PUT", {decision:"rejected"})).status, 403);
  assert.equal((await api(reviewer, pathFor(held,"decision"), "PUT", {decision:"rejected"})).status, 200);
  assert.equal((await api(reviewer, pathFor(held,"decision"), "PUT", {decision:"rejected"})).status, 200);
  assert.equal((await api(reviewer, pathFor(held,"decision"), "PUT", {decision:"approved"})).status, 409);
  assert.equal((await api(user, pathFor(held,"invitation"), "PUT")).status, 404);
  assert.deepEqual((await api(user,"/me/membership")).body.quotas.publicChallenges, {limit:2,used:1,remaining:1});
  assert.equal((await api(user,pathFor(denied,"reservation"),"PUT")).status, 200);
  const later = await readMembership(pool,user.id,new Date(Date.now()+36*day));
  assert.deepEqual(later.quotas.publicChallenges, {limit:2,used:0,remaining:2});
  await grant(user,"plus");
  const plus = (await api(user,"/me/membership")).body;
  assert.equal(plus.plan, "plus");
  assert.equal(plus.publicChallengeRetentionMonths, 12);
  assert.equal(plus.permissions.earlyChallengeFinish, true);
  assert.equal(plus.permissions.subscriptionReminders, true);
  assert.equal(plus.quotas.publicChallenges.remaining, null);
  assert.equal((await api(user,pathFor(randomUUID(),"reservation"),"PUT")).status, 200);
});

test("three distinct accepted invitations unlock only their challenge, including an explicit OTP invitation", async t => {
  const {pool, ids, phones, sms, account, api, grant, approvedChallenge} = await fixture(t);
  const owner = await account(), reviewer = await account({role:"admin"}), sender = await account();
  const [friend1, friend2, otherSender] = await Promise.all([account(), account(), account()]);
  await grant(owner);
  const first = await approvedChallenge(owner, reviewer), second = await approvedChallenge(owner, reviewer);
  const issue = async (actor,id) => (await api(actor,pathFor(id,"invitation"),"PUT")).body.inviteCode;
  const code = await issue(sender, first);
  const accept = (actor,inviteCode) => api(actor,"/membership/invitations/accept","POST",{inviteCode});
  const access = async id => (await api(sender,pathFor(id,"access"))).body;
  assert.deepEqual((await api(owner,pathFor(first,"access"))).body.coach, {participantCount:0});
  assert.equal((await access(first)).coach, undefined);
  assert.equal(await issue(sender, first), code);
  assert.equal((await api(sender,"/membership/invitations/accept","POST",{inviteCode:code,inviteeId:friend1.id})).status, 400);
  assert.equal((await accept(null,code)).status, 401);
  assert.equal((await accept(sender,code)).body.error, "self_invitation");
  assert.equal((await api(sender,pathFor(first,"join"),"PUT")).body.error, "challenge_invitations_required");
  assert.deepEqual((await Promise.all([accept(friend1,code),accept(friend1,code)])).map(r=>r.status), [200,200]);
  assert.equal((await access(first)).acceptedInvites, 1);
  assert.equal((await accept(friend1, await issue(otherSender,first))).body.error, "invitation_already_attributed");
  assert.equal((await accept(friend1, await issue(sender, second))).status, 200);
  await accept(friend2,code);
  assert.equal((await access(first)).state, "locked");
  const phone = "+989"+String(randomInt(1000000000)).padStart(9,"0");
  phones.push(phone);
  const otp = await api(null,"/auth/otp/request","POST",{phone});
  assert.equal(otp.status,202);
  const verified = await api(null,"/auth/otp/verify","POST",{
    challengeId:otp.body.challengeId, code:sms.get(phone), inviteCode:code});
  assert.equal(verified.status, 200);
  ids.push(verified.body.userId);
  const fresh = {token:verified.body.token};
  assert.equal((await accept(fresh,code)).status, 200);
  assert.equal((await access(first)).acceptedInvites, 3);
  assert.equal((await access(first)).state, "can_join");
  assert.equal((await access(second)).state, "locked");
  const joined = await Promise.all([1,2].map(()=>api(sender,pathFor(first,"join"),"PUT")));
  assert.equal(joined[0].body.state, "member");
  assert.deepEqual(joined[0],joined[1]);
  assert.deepEqual((await api(owner,pathFor(first,"access"))).body.coach, {participantCount:1});
  assert.equal((await access(first)).coach, undefined);
  assert.equal((await api(friend2,pathFor(first,"access"))).body.state, "locked");
  const period = await grant(sender);
  await pool.query("UPDATE winext.subscription_periods SET ends_at=clock_timestamp() WHERE id=$1",[period.id]);
  assert.equal((await access(first)).state, "history_only");
  assert.equal((await access(first)).joinedAt, joined[0].body.joinedAt);
  assert.equal((await api(sender,pathFor(first,"join"),"PUT")).body.error,"subscription_expired");
  await grant(sender);
  assert.equal((await access(first)).state, "member");
  assert.equal((await access(second)).state, "can_join");
});

test("both duel seats consume a Tehran day only once, including competition for the final daily place", async t => {
  const {pool,account,api} = await fixture(t);
  const host = await account(), guest = await account({age:50});
  const create = (user,id) => api(user,"/duels/"+id,"PUT",duelRules);
  const join = (user,id) => api(user,"/duels/"+id+"/accept","POST");
  const rooms = Array.from({length:4},()=>randomUUID());
  assert.equal((await create(guest,randomUUID())).body.error,"duel_creation_not_allowed");
  for (const id of rooms) assert.equal((await create(host,id)).status,200);
  const first = await Promise.all([join(guest,rooms[0]),join(guest,rooms[0])]);
  assert.deepEqual(first.map(r=>r.status),[200,200]);
  const competing = await Promise.all(rooms.slice(1,3).map(id=>join(guest,id)));
  assert.deepEqual(competing.map(r=>r.status).sort(),[200,409]);
  assert.equal(competing.find(r=>r.status===409).body.error,"duel_quota_reached");
  assert.deepEqual((await api(guest,"/me/membership")).body.quotas.duels,{limit:2,used:2,remaining:0});
  await assert.rejects(pool.query("UPDATE winext.duels SET guest_id=$2 WHERE id=$1", [rooms[3],guest.id]), {code:"WX182"});
  await assert.rejects(pool.query(`INSERT INTO winext.duels(id,host_id,exercise,round_count,round_seconds)
    VALUES ($1,$2,'plank',1,60)`, [randomUUID(),guest.id]), {code:"WX181"});
  assert.equal((await join(guest,rooms[0])).status,200);
  await pool.query("UPDATE winext.users SET created_at=now()-interval '10 days' WHERE id=$1",[host.id]);
  assert.equal((await create(host,rooms[3])).status,200);
  const next = await account({age:10});
  assert.equal((await join(next,rooms[3])).body.error,"opponent_duel_quota_reached");
  assert.equal((await api(next,"/me/membership")).body.quotas.duels.used,0);
  await pool.query("UPDATE winext.duels SET paired_on=paired_on-1 WHERE id=$1",[rooms[0]]);
  assert.equal((await join(next,rooms[3])).status,200);
  assert.equal((await api(guest,"/me/membership")).body.quotas.duels.remaining,1);
});
