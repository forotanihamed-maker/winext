import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import test from "node:test";
import { bootstrapAdmin } from "../src/access.ts";
import { createPool } from "../src/db.ts";
import { sha256 } from "../src/identity.ts";
import { migrate } from "../src/migrate.ts";
import { createApi } from "../src/server.ts";

test("session roles, coach scope and audited administrative changes", async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const pool = createPool(process.env.TEST_DATABASE_URL);
  const accounts = ["root","coach","member","other","content_admin","support_admin","finance_admin"].map(name => ({
    name, id:randomUUID(), token:randomBytes(32).toString("base64url"),
  }));
  const [admin, coach, member, other, ...staff] = accounts;
  const ids = accounts.map(account=>account.id);
  t.after(async () => {
    try {
      await pool.query("DELETE FROM winext.access_audit WHERE target_id=ANY($1::uuid[])",[ids]);
      await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])",[ids]);
    } finally { await pool.end(); }
  });
  await migrate(pool);
  for (const {id,name,token} of accounts) {
    await pool.query("INSERT INTO winext.users(id,display_name) VALUES($1,$2)",[id,name]);
    await pool.query("INSERT INTO winext.sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",
      [sha256(token),id]);
  }
  await pool.query("UPDATE winext.users SET phone=$1 WHERE id=$2",["+989"+String(randomInt(1e9)).padStart(9,"0"),admin.id]);
  // Use only fixture accounts if the dedicated test database already has a bootstrap admin.
  const existing = await pool.query("SELECT 1 FROM winext.users WHERE role='admin' LIMIT 1");
  if (existing.rowCount) await pool.query("UPDATE winext.users SET role='admin' WHERE id=$1",[admin.id]);
  else {
    await assert.rejects(bootstrapAdmin(pool,other.id),{message:"verified_regular_account_required"});
    await bootstrapAdmin(pool,admin.id);
    const boot = await pool.query("SELECT actor_id,action FROM winext.access_audit WHERE target_id=$1",[admin.id]);
    assert.deepEqual(boot.rows,[{actor_id:null,action:"admin.bootstrap"}]);
  }
  await assert.rejects(bootstrapAdmin(pool,other.id),{message:"admin_already_exists"});

  const server = createApi(pool).listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin = "http://127.0.0.1:"+server.address().port;
  const call = (path, method, who, body) => fetch(origin+path,{
    method,headers:{"content-type":"application/json",...(who ? {authorization:"Bearer "+who.token} : {})},
    body:body===undefined ? undefined : JSON.stringify(body),
  });
  const role = (who,target,r)=>call("/admin/users/"+target.id+"/role","PUT",who,{role:r});
  const scope = "/admin/coaches/"+coach.id+"/users/"+member.id;
  const lookup = "/coach/users/"+member.id;
  assert.equal((await call("/admin/audit","GET")).status,401);
  assert.equal((await call("/me","GET",member)).status,200);
  assert.equal((await (await call("/me","GET",member)).json()).role,"user");
  assert.equal((await call("/me","PATCH",member,{role:"admin"})).status,400);
  assert.equal((await role(member,member,"admin")).status,403);
  assert.equal((await role(admin,admin,"user")).status,409);
  assert.equal((await role(admin,coach,"invalid")).status,400);
  for (const person of staff) {
    assert.equal((await role(admin,person,person.name)).status,204);
    assert.equal((await call("/admin/audit","GET",person)).status,403);
    assert.equal((await role(person,person,"admin")).status,403);
    assert.equal((await call(lookup,"GET",person)).status,403);
  }
  const assignCoach = await Promise.all([role(admin,coach,"coach"),role(admin,coach,"coach")]);
  assert.deepEqual(assignCoach.map(r=>r.status),[204,204]);
  assert.equal((await call(lookup,"GET",coach)).status,404);
  assert.equal((await call(scope,"PUT",coach)).status,403);
  assert.equal((await call(scope,"PUT",admin)).status,204);
  assert.equal((await call(scope,"PUT",admin)).status,204);
  assert.equal((await call(lookup,"GET",member)).status,403);
  assert.deepEqual(await (await call(lookup,"GET",coach)).json(),{id:member.id,displayName:member.name});
  assert.equal((await call("/coach/users/"+other.id,"GET",coach)).status,404);
  assert.equal((await call("/coach/users/"+randomUUID(),"GET",coach)).status,404);
  assert.equal((await call(scope,"DELETE",admin)).status,204);
  assert.equal((await call(lookup,"GET",coach)).status,404);
  assert.equal((await call(scope,"PUT",admin)).status,204);
  assert.equal((await role(admin,coach,"user")).status,204);
  assert.equal((await call(lookup,"GET",coach)).status,403);
  assert.equal((await role(admin,coach,"coach")).status,204);
  assert.equal((await call(lookup,"GET",coach)).status,404);

  const audit = await (await call("/admin/audit","GET",admin)).json();
  const events = audit.entries.filter(e=>e.actorId===admin.id && (e.targetId===coach.id || e.coachId===coach.id));
  assert.deepEqual(events.map(e=>e.action).reverse(),[
    "role.change","coach.assign","coach.remove","coach.assign","coach.remove","role.change","role.change",
  ]);
  assert.equal(events.at(-1).oldRole,"user");
  assert.equal(events.at(-1).newRole,"coach");
  assert.ok(events.every(e=>typeof e.occurredAt==="string"));
  const next = await (await call("/admin/audit?before="+events[0].id,"GET",admin)).json();
  assert.ok(next.entries.every(e=>BigInt(e.id)<BigInt(events[0].id)));
  assert.equal((await call("/admin/audit?before=bad","GET",admin)).status,400);
  assert.equal((await call("/admin/audit","DELETE",admin)).status,405);

  assert.equal((await role(admin,other,"admin")).status,204);
  const demotions = await Promise.all([role(admin,other,"user"),role(other,admin,"user")]);
  assert.deepEqual(demotions.map(r=>r.status).sort(),[204,403]);
});
