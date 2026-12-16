import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { createPool } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import { createApi } from "../src/server.ts";

async function fixture(t) {
  assert.ok(process.env.TEST_DATABASE_URL);
  const pool = createPool(process.env.TEST_DATABASE_URL);
  await migrate(pool);
  const users = Array.from({length:4},()=>randomUUID());
  const [owner,other,content,support] = users;
  const api = createApi(pool, async req=>users.find(id=>id===req.headers.authorization) ?? null).listen(0,"127.0.0.1");
  await once(api,"listening");
  t.after(async()=>{
    try {
      await new Promise(resolve=>api.close(resolve));
      await pool.query("DELETE FROM winext.personal_challenges WHERE owner_id=ANY($1::uuid[])",[users]);
      await pool.query("DELETE FROM winext.fixed_challenge_members WHERE user_id=ANY($1::uuid[])",[users]);
      await pool.query("DELETE FROM winext.fixed_challenges WHERE publisher_id=ANY($1::uuid[])",[users]);
      await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])",[users]);
    } finally { await pool.end(); }
  });
  for (const [i,id] of users.entries()) await pool.query(
    "INSERT INTO winext.users(id,role,created_at) VALUES($1,$2,now()-interval '100 days')",
    [id,["user","user","content_admin","support_admin"][i]]);
  async function call(user, path, method="GET", data, expected=200) {
    const res = await fetch("http://127.0.0.1:"+api.address().port+path,{
      method,headers:{authorization:user??"", "content-type":"application/json"},body:JSON.stringify(data)
    });
    const value = await res.json();
    assert.equal(res.status,expected,method+" "+path+" "+JSON.stringify(value));
    return value;
  }
  return {pool,call,owner,other,content,support};
}

test("fixed calendar is published once by staff and joined once by a basic account", async t=>{
  const {pool,call,owner,other,content,support}=await fixture(t);
  const id=randomUUID(), path="/fixed-challenges/"+id;
  const data={title:"هر روز یک قدم",category:"ورزش",calendar:["پیاده‌روی","تمرین دوم"]};
  for (const actor of [owner,support,null]) await call(actor,"/admin"+path,"PUT",data,actor?403:401);
  for(const calendar of [[],[""],["یک",null],["  "]]) await call(content,"/admin"+path,"PUT",{...data,calendar},400);
  const publish=()=>call(content,"/admin"+path,"PUT",data);
  const [a,b]=await Promise.all([publish(),publish()]);
  assert.deepEqual(a,b);
  assert.equal(a.days,2);
  await call(content,"/admin"+path,"PUT",{...data,title:"تغییر"},409);
  const result=(await call(owner,"/fixed-challenges")).items.find(row=>row.id===id);
  assert.equal(result.start,null);
  assert.ok(!("calendar" in result));
  await call(owner,path+"/days/1","GET",undefined,404);
  const [first,retry]=await Promise.all([1,2].map(()=>call(owner,path+"/join","PUT")));
  assert.deepEqual(first,retry);
  assert.equal(first.activity,data.calendar[0]);
  assert.equal((await call(owner,path+"/days/2")).activity,data.calendar[1]);
  await call(owner,path+"/days/3","GET",undefined,404);
  await call(other,path+"/days/1","GET",undefined,404);
  assert.equal((await pool.query("SELECT 1 FROM winext.fixed_challenge_members WHERE challenge_id=$1",[id])).rowCount,1);
});

test("personal challenge ownership, required fields, optimistic edits and no quota use", async t=>{
  const {pool,call,owner,other,support}=await fixture(t);
  const list="/me/personal-challenges", path=list+"/"+randomUUID();
  const data={goal:"  مطالعه  ",rules:"روزی یک صفحه",days:30,level:"مبتدی",category:"رشد ذهنی"};
  await call(null,path,"PUT",data,401);
  for(const bad of [{days:0},{days:1.2},{days:"5"},{revision:null},{goal:"  "},{rules:""},{level:"1"},{category:"؟"},{ownerId:other},{sendToSupport:1}])
    await call(owner,path,"PUT",{...data,...bad},400);
  const created=await call(owner,path,"PUT",data);
  assert.equal(created.goal,"مطالعه");
  assert.equal(created.status,"private");
  assert.deepEqual(await call(owner,path,"PUT",data),created);
  for(const actor of [other,support]){
    await call(actor,path,"GET",undefined,404);
    await call(actor,path,"PUT",data,404);
    assert.equal((await call(actor,list)).items.length,0);
  }
  const edited=await call(owner,path,"PUT",{...data,revision:1,days:50});
  assert.equal(edited.revision,2);
  await call(owner,path,"PUT",{...data,revision:1,days:51},409);
  assert.deepEqual(await call(owner,path),edited);
  await call(owner,list+"?ownerId="+other,"GET",undefined,400);
  assert.equal((await pool.query("SELECT 1 FROM winext.public_challenge_reservations WHERE owner_id=$1",[owner])).rowCount,0);
});
