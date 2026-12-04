import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import test from "node:test";
import { createPool } from "../src/db.ts";
import { createApi } from "../src/server.ts";
import { migrate } from "../src/migrate.ts";
import { sha256 } from "../src/identity.ts";

test("mobile identity, one-time challenges, session revocation and password recovery", async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const pool = createPool(process.env.TEST_DATABASE_URL);
  await migrate(pool);
  const phone = "+989" + String(randomInt(1000000000)).padStart(9,"0");
  const sms = new Map();
  let simulateFailure = false;
  const options = {otpSecret:randomBytes(32).toString("hex"), sendCode:async (number,code) => {
    if (simulateFailure) throw new Error("test transport failed");
    sms.set(number,code);
  }};
  const server = createApi(pool,undefined,options).listen(0,"127.0.0.1");
  await once(server,"listening");
  const origin = "http://127.0.0.1:"+server.address().port;
  const duel = randomUUID();
  const extraPhones = [];
  t.after(async () => {
    await new Promise(resolve=>server.close(resolve));
    try {
      await pool.query("DELETE FROM winext.duels WHERE id=$1",[duel]);
      await pool.query("DELETE FROM winext.users WHERE phone=$1",[phone]);
      await pool.query("DELETE FROM winext.otp_challenges WHERE phone=ANY($1)",[[phone,...extraPhones]]);
      const keys = [phone,...extraPhones].flatMap(n => ["sms-phone","password-phone"].map(k=>k+":"+sha256(n).toString("hex")));
      keys.push(...["sms-ip","password-ip"].map(k=>k+":"+sha256("127.0.0.1").toString("hex")));
      await pool.query("DELETE FROM winext.auth_limits WHERE key=ANY($1)",[keys]);
    } finally { await pool.end(); }
  });

  async function call(path,method,payload,token) {
    const res = await fetch(origin+path,{method,headers:{"content-type":"application/json",
      ...(token ? {authorization:"Bearer "+token}: {})},body:payload===undefined?undefined:JSON.stringify(payload)});
    return {status:res.status,body:res.status===204?null:await res.json()};
  }
  const request = number => call("/auth/otp/request","POST",{phone:number});
  const verify = (id,code,fields={})=>call("/auth/otp/verify","POST",{challengeId:id,code,...fields});
  const issueAgain = async () => {
    await pool.query("UPDATE winext.otp_challenges SET resend_after=now() WHERE phone=$1",[phone]);
    const response = await request(phone);
    assert.equal(response.status,202);
    return response.body.challengeId;
  };
  const secret = "first-test-passphrase";
  const updated = "changed-test-passphrase";
  const login = password=>call("/auth/login","POST",{phone,password});
  assert.equal((await request("123")).status,400);
  const first = await request("0"+phone.slice(3));
  assert.equal(first.status,202);
  assert.deepEqual(Object.keys(first.body).sort(),["challengeId","expiresInSeconds"]);
  assert.equal((await request(phone)).status,429);
  const id = first.body.challengeId;
  const code = sms.get(phone);
  const wrong = code==="000000"?"111111":"000000";
  assert.equal((await verify(id,wrong)).status,401);
  assert.equal((await verify(id,code,{birthDate:"2002-02-31"})).status,400);
  const parallel = await Promise.all([1,2].map(()=>verify(id,code,{birthDate:"2002-02-20",inviteCode:"alpha"})));
  assert.deepEqual(parallel.map(r=>r.status).sort(),[200,401]);
  const {token,userId} = parallel.find(r=>r.status===200).body;
  assert.equal((await call("/me","GET",undefined,token)).body.birthDate,"2002-02-20");
  assert.equal((await call("/me","PATCH",{displayName:"مربی"},token)).body.displayName,"مربی");
  assert.equal((await call("/duels/"+duel,"PUT",{exercise:"squat",roundCount:2,roundSeconds:30},token)).status,200);

  assert.equal((await call("/auth/password","PUT",{password:secret},token)).status,204);
  assert.equal((await call("/auth/password","PUT",{password:updated},token)).status,403);
  assert.equal((await login(updated)).status,401);
  const signedIn = await login(secret);
  assert.equal(signedIn.body.userId,userId);
  const nextId = await issueAgain();
  const recovered = await verify(nextId,sms.get(phone),{birthDate:"2010-01-01",inviteCode:"replacement"});
  assert.equal(recovered.body.userId,userId);
  const fresh = recovered.body.token;
  assert.equal((await call("/me","GET",undefined,fresh)).body.birthDate,"2002-02-20");
  assert.equal((await call("/auth/password","PUT",{password:updated},fresh)).status,204);
  assert.equal((await call("/me","GET",undefined,signedIn.body.token)).status,401);
  assert.equal((await call("/duels/"+duel,"GET",undefined,token)).status,401);
  assert.equal((await login(secret)).status,401);
  const latest = (await login(updated)).body.token;
  assert.equal((await call("/auth/logout","POST",undefined,latest)).status,204);
  assert.equal((await call("/me","GET",undefined,latest)).status,401);
  await pool.query("UPDATE winext.sessions SET expires_at=now() WHERE token_hash=$1",[sha256(fresh)]);
  assert.equal((await call("/me","GET",undefined,fresh)).status,401);

  const expired = await issueAgain();
  await pool.query("UPDATE winext.otp_challenges SET expires_at=now() WHERE id=$1",[expired]);
  assert.equal((await verify(expired,sms.get(phone))).status,401);
  const locked = await issueAgain();
  const good = sms.get(phone);
  for (let i=0;i<5;i++) assert.equal((await verify(locked,good==="000000"?"111111":"000000")).status,401);
  assert.equal((await verify(locked,good)).status,401);

  const other = "+989"+String(randomInt(1000000000)).padStart(9,"0");
  extraPhones.push(other);
  simulateFailure = true;
  assert.equal((await request(other)).status,503);
  assert.equal((await pool.query("SELECT delivered FROM winext.otp_challenges WHERE phone=$1",[other])).rows[0].delivered,false);
});
