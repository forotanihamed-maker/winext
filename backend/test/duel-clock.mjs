import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { io } from "socket.io-client";
import { createClient } from "redis";
import { createPool } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import { createApi } from "../src/server.ts";
import { acceptDuel, createDuel } from "../src/duels.ts";

test("two authenticated seats share one round timeline across retries and reconnects", async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const pool = createPool(process.env.TEST_DATABASE_URL);
  const actors = [randomUUID(),randomUUID(),randomUUID()], id=randomUUID();
  const sockets=[], servers=[];
  let redis;
  t.after(async()=>{
    for (const socket of sockets) socket.disconnect();
    await Promise.all(servers.map(server=>new Promise(resolve=>server.close(resolve))));
    if (redis?.isOpen) { await redis.del("winext:duels:clock:v1:"+id); await redis.quit(); }
    try {
      await pool.query("DELETE FROM winext.duels WHERE id=$1",[id]);
      await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])",[actors]);
    } finally { await pool.end(); }
  });
  await migrate(pool);
  await pool.query("INSERT INTO winext.users(id) SELECT unnest($1::uuid[])",[actors]);
  await createDuel(pool,id,actors[0],{exercise:"squat",roundCount:2,roundSeconds:30});
  for(let i=0;i<(process.env.REDIS_URL ? 2 : 1);i++){
    const server=createApi(pool,async req=>actors.find(actor=>req.headers.authorization==="Bearer "+actor)??null);
    servers.push(server);server.listen(0,"127.0.0.1");await once(server,"listening");
  }
  const origin=server=>"http://127.0.0.1:"+server.address().port;
  const request=(suffix,actor=0,method="GET")=>fetch(origin(servers[0])+"/duels/"+id+"/clock"+suffix,{
    method,headers:{authorization:"Bearer "+actors[actor]}});
  assert.equal((await request("/1/ready",0,"POST")).status,409);
  await acceptDuel(pool,id,actors[1]);
  assert.equal((await request("",2)).status,404);
  assert.equal((await request("/2/ready",1,"POST")).status,409);
  await pool.query("UPDATE winext.duels SET scheduled_at=now()+interval '1 hour' WHERE id=$1",[id]);
  assert.equal((await request("/1/ready",0,"POST")).status,409);
  await pool.query("UPDATE winext.duels SET scheduled_at=NULL WHERE id=$1",[id]);
  function client(actor,server) {
    const s=io(origin(server),{path:"/duel-events",auth:{duelId:id},extraHeaders:{authorization:"Bearer "+actors[actor]},
      transports:["websocket"],reconnection:false,autoConnect:false,forceNew:true});
    sockets.push(s);return s;
  }
  const unauthorized=client(2,servers[0]);
  const denied=once(unauthorized,"connect_error");unauthorized.connect();
  assert.equal((await denied)[0].message,"duel_not_found");
  const host=client(0,servers[0]), guest=client(1,servers.at(-1));
  async function connect(socket){const done=once(socket,"connect");socket.connect();await done;}
  await Promise.all([connect(host),connect(guest)]);
  if(process.env.REDIS_URL){
    redis=createClient({url:process.env.REDIS_URL});await redis.connect();
    for(let i=0;i<100;i++){
      const [,count]=await redis.sendCommand(["PUBSUB","NUMSUB","winext:duels:clock:v1"]);
      if(Number(count)>=2) break;
      await delay(50);
    }
  }
  const signal=once(guest,"round:changed",{signal:AbortSignal.timeout(8000)});
  const first=(await host.timeout(6000).emitWithAck("round:ready",1)).state;
  assert.equal(first.hostReady,true);assert.equal(first.startsAt,null);await signal;
  await pool.query("UPDATE winext.duel_clock SET ready_until=now()-interval '1 second' WHERE duel_id=$1",[id]);
  const lonely=(await guest.timeout(6000).emitWithAck("round:ready",1)).state;
  assert.equal(lonely.hostReady,false);assert.equal(lonely.startsAt,null);
  await Promise.all([request("/1/ready",0,"POST"),request("/1/ready",1,"POST"),
    host.timeout(6000).emitWithAck("round:ready",1)]);
  const a=(await host.timeout(6000).emitWithAck("round:sync")).state;
  assert.ok(a.startsAt && a.endsAt-a.startsAt===30000);assert.equal(a.round,1);
  guest.disconnect();await connect(guest);
  const b=(await guest.timeout(6000).emitWithAck("round:ready",1)).state;
  assert.equal(b.startsAt,a.startsAt);assert.equal(b.endsAt,a.endsAt);
  if(redis){
    let cached;
    for(let i=0;i<50;i++){
      cached=JSON.parse(await redis.get("winext:duels:clock:v1:"+id));
      if(cached?.startsAt===a.startsAt) break;
      await delay(50);
    }
    assert.equal(cached?.endsAt,a.endsAt);
  }
  await pool.query("UPDATE winext.duel_clock SET starts_at=now()-interval '31 seconds',ends_at=now()-interval '1 second' WHERE duel_id=$1",[id]);
  const next=await (await request("/1/ready",0,"POST")).json();
  assert.equal(next.round,2);assert.equal(next.hostReady,false);assert.equal(next.startsAt,null);
  await Promise.all([request("/2/ready",0,"POST"),request("/2/ready",1,"POST")]);
  assert.ok((await (await request("")).json()).startsAt);
  assert.equal((await request("/3/ready",0,"POST")).status,400);
});
