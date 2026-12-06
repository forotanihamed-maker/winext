import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createPool } from "../src/db.ts";
import { createApi } from "../src/server.ts";
import { migrate } from "../src/migrate.ts";
import { decideWinner, finalizeDuel } from "../src/duels.ts";

const rules = { exercise: "push_up", roundCount: 2, roundSeconds: 30 };

test("round wins take precedence, aggregate breaks ties, and equal performance draws", () => {
  const decide = rounds => decideWinner({ ...rules, roundCount: rounds.length }, { rounds });
  assert.equal(decide([{host:2,guest:1},{host:3,guest:2},{host:0,guest:20}]), "host");
  assert.equal(decide([{host:1,guest:2},{host:5,guest:2}]), "host");
  assert.equal(decide([{host:1,guest:2},{host:3,guest:2}]), null);
  assert.throws(() => decideWinner({ ...rules, exercise: "plank", roundCount: 1 },
    { rounds: [{host:31,guest:2}] }), { code: "invalid_performance" });
});

test("HTTP seats, replay protection and final rewards on PostgreSQL", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to a dedicated test database");
  const pool = createPool(process.env.TEST_DATABASE_URL);
  const actors = Array.from({length:3}, () => randomUUID());
  const ids = [];
  t.after(async () => {
    try {
      for (const table of ["duel_results","duel_rounds"]) {
        await pool.query(`DELETE FROM winext.${table} WHERE duel_id=ANY($1::uuid[])`, [ids]);
      }
      await pool.query("DELETE FROM winext.duels WHERE id=ANY($1::uuid[])", [ids]);
      await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])", [actors]);
    } finally { await pool.end(); }
  });
  await migrate(pool);
  await pool.query("INSERT INTO winext.users (id,competition_tier) SELECT id,13 FROM unnest($1::uuid[]) AS u(id)", [actors]);
  // Opaque test sessions exercise the same authentication boundary as a future OTP session.
  const sessions = new Map(actors.map((id,i) => ["Bearer test-"+i,id]));
  const server = createApi(pool, async req => sessions.get(req.headers.authorization) ?? null).listen(0,"127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server,"listening");
  const call = (path, method, actor, body) => fetch("http://127.0.0.1:"+server.address().port+"/duels/"+path, {
    method, headers: { authorization: "Bearer test-"+actor, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const create = async () => {
    const id = randomUUID();
    ids.push(id);
    assert.equal((await call(id,"PUT",0,rules)).status,200);
    return id;
  };
  const collection = async (actor, suffix="") => {
    const response = await fetch("http://127.0.0.1:"+server.address().port+"/duels"+suffix,
      {headers:{authorization:"Bearer test-"+actor}});
    return {status:response.status, data:await response.json()};
  };
  assert.equal((await collection(99)).status,401);
  const publicId=randomUUID(), privateId=randomUUID(), lateId=randomUUID();
  ids.push(publicId,privateId,lateId);
  const scheduledAt=new Date(Date.now()+3600000).toISOString();
  const published={...rules,listed:true,scheduledAt};
  assert.equal((await call(publicId,"PUT",0,published)).status,200);
  assert.equal((await call(publicId,"PUT",0,published)).status,200);
  assert.equal((await call(publicId,"PUT",0,rules)).status,409);
  assert.equal((await call(privateId,"PUT",0,rules)).status,200);
  assert.equal((await call(lateId,"PUT",0,{...published,scheduledAt:"2001-01-01T12:00:00.000Z"})).status,400);
  const page=await collection(1,"?exercise=push_up");
  assert.ok(page.data.open.some(r=>r.id===publicId&&r.scheduledAt===scheduledAt));
  assert.ok(!page.data.open.some(r=>r.id===privateId));
  assert.ok(!(await collection(1,"?exercise=plank")).data.open.some(r=>r.id===publicId));
  assert.equal((await call(privateId+"/preview","GET",1)).status,200);
  assert.equal((await call(privateId+"/cancel","POST",1)).status,404);
  assert.equal((await call(privateId+"/cancel","POST",0)).status,200);
  assert.equal((await call(privateId+"/cancel","POST",0)).status,200);
  assert.equal((await call(privateId+"/accept","POST",1)).status,409);
  assert.equal((await call(privateId+"/preview","GET",1)).status,404);
  const simultaneous=await Promise.all([1,2].map(n=>call(publicId+"/accept","POST",n)));
  assert.deepEqual(simultaneous.map(x=>x.status).sort(),[200,409]);
  const accepted=simultaneous.findIndex(x=>x.status===200)+1;
  assert.ok((await collection(accepted)).data.mine.some(r=>r.id===publicId&&r.seat==="guest"&&r.status==="paired"));
  assert.equal((await call(publicId+"/cancel","POST",0)).status,409);
  assert.equal((await call(publicId+"/preview","GET",accepted===1?2:1)).status,404);
  const id = await create();
  assert.equal((await call(id,"PUT",0,rules)).status,200);
  assert.equal((await call(id,"PUT",0,{...rules,roundCount:3})).status,409);
  assert.equal((await call(id,"PUT",0,{...rules,exercise:"unknown"})).status,400);
  assert.equal((await call(id,"GET",99)).status,401);
  assert.equal((await call(id,"GET",1)).status,404);
  assert.equal((await call(id+"/accept","POST",0)).status,409);
  const race = await Promise.all([1,2].map(a=>call(id+"/accept","POST",a)));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  const guest = race.findIndex(r=>r.status===200)+1;
  assert.equal((await call(id+"/accept","POST",guest)).status,200);
  const finish = { rounds: [{host:7,guest:1},{host:3,guest:4}] };
  const [a,b] = await Promise.all([finalizeDuel(pool,id,finish),finalizeDuel(pool,id,finish)]);
  assert.deepEqual(a,{winner:"host",reason:"rounds",rewardPoints:50});
  assert.deepEqual(b,a);
  await assert.rejects(finalizeDuel(pool,id,{rounds:[{host:8,guest:1},finish.rounds[1]]}),{code:"result_conflict"});
  const view = await (await call(id,"GET",guest)).json();
  assert.equal(view.status,"finished");
  assert.deepEqual(view.rounds,finish.rounds);
  assert.deepEqual(view.result,a);
  const sums = await pool.query("SELECT count(*)::int AS receipts, sum(reward_points)::int AS points FROM winext.duel_results WHERE duel_id=$1",[id]);
  assert.deepEqual(sums.rows[0],{receipts:1,points:50});
  const tie = await create();
  await call(tie+"/accept","POST",1);
  await assert.rejects(finalizeDuel(pool,tie,{rounds:[]}),{code:"invalid_rounds"});
  const draw = await finalizeDuel(pool,tie,{rounds:[{host:0,guest:2},{host:2,guest:0}]});
  assert.deepEqual(draw,{winner:null,reason:"rounds",rewardPoints:0});
  const timedOut = await create();
  await call(timedOut+"/accept","POST",1);
  assert.deepEqual(await finalizeDuel(pool,timedOut,{rounds:[],disconnected:"host"}),
    {winner:"guest",reason:"disconnect",rewardPoints:50});
});
