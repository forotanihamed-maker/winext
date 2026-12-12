import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { bindBillingMode, reconcilePayments } from "../src/billing.ts";
import { subscriptionCalendarDays } from "../src/billing-calendar.ts";
import { createPool } from "../src/db.ts";
import { sha256 } from "../src/identity.ts";
import { recordPaidPeriod } from "../src/membership.ts";
import { migrate } from "../src/migrate.ts";
import { configuredGateway } from "../src/payment-gateway.ts";
import { createApi } from "../src/server.ts";
import { transaction } from "../src/transaction.ts";

// Emulate the PSP's HTTP protocol at the transport boundary; the adapter, web
// callback, authenticated API, migrations and membership store all run normally.
async function fixture(t) {
  assert.ok(process.env.TEST_DATABASE_URL);
  const pool = createPool(process.env.TEST_DATABASE_URL), accounts = [], servers = [];
  await migrate(pool);
  const payments = new Map(), requests = [], options = {openFailure:false};
  const env = {WINEXT_PAYMENT_MODE:"sandbox", ZARINPAL_MERCHANT_ID:randomUUID(),
    WINEXT_PAYMENT_CALLBACK_BASE:"https://stage.example/api/billing/callback/"};
  let serial = 100;
  const gateway = configuredGateway(env, async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push({url, body});
    assert.equal(body.merchant_id, env.ZARINPAL_MERCHANT_ID);
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    const reply = (data, error, status=200) => Response.json({data, errors:error ? {code:error} : []}, {status});
    if (url === "https://sandbox.zarinpal.com/pg/v4/payment/request.json") {
      if (options.openFailure) throw new Error("offline");
      assert.equal(body.currency, "IRR");
      assert.equal(body.callback_url, env.WINEXT_PAYMENT_CALLBACK_BASE + body.metadata.order_id);
      const authority = "S" + randomUUID().replaceAll("-","") + "001";
      payments.set(authority, {id:body.metadata.order_id, amount:body.amount, ref:String(++serial),
        approved:false, verified:false, loseReply:false, badEcho:false});
      return reply({code:100, authority});
    }
    assert.equal(url, "https://sandbox.zarinpal.com/pg/v4/payment/verify.json");
    const entry = payments.get(body.authority);
    if (!entry || entry.amount !== body.amount) return reply([], -50, 400);
    if (!entry.approved) return reply([], -51, 400);
    if (entry.badEcho) return reply({code:100, amount:entry.amount+10, ref_id:entry.ref});
    const code = entry.verified ? 101 : 100;
    entry.verified = true;
    if (entry.loseReply) { entry.loseReply = false; throw new Error("response lost after settlement"); }
    return reply({code, ref_id:code === 101 && entry.omitReference ? undefined : entry.ref,
      authority:body.authority, amount:entry.amount, metadata:{order_id:entry.id}});
  });
  async function serve(active) {
    const server = createApi(pool, undefined, {}, active).listen(0,"127.0.0.1");
    servers.push(server);
    await once(server,"listening");
    return "http://127.0.0.1:" + server.address().port;
  }
  t.after(async () => {
    try {
      await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
      await pool.query("DELETE FROM winext.subscription_orders WHERE user_id=ANY($1::uuid[])",[accounts]);
      await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])",[accounts]);
    } finally { await pool.end(); }
  });
  const url = await serve(gateway);
  async function account(role="user") {
    const id=randomUUID(), token=randomBytes(32).toString("base64url");
    accounts.push(id);
    await pool.query("INSERT INTO winext.users (id,role,created_at) VALUES ($1,$2,now()-interval '30 days')",[id,role]);
    await pool.query("INSERT INTO winext.sessions (token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 day')",[sha256(token),id]);
    return {id, token};
  }
  async function api(actor,path,method="GET",body,base=url) {
    const headers = {};
    if (actor) headers.authorization = "Bearer " + actor.token;
    if (body !== undefined) headers["content-type"]="application/json";
    const res = await fetch(base+path,{method,headers,body:JSON.stringify(body)});
    return {status:res.status, body:res.headers.get("content-type").includes("json") ? await res.json() : await res.text()};
  }
  const path = id => "/billing/orders/" + id;
  async function open(actor, plan="pro", id=randomUUID()) {
    const result = await api(actor,path(id),"PUT",{plan});
    assert.equal(result.status,200,JSON.stringify(result.body));
    const authority = new URL(result.body.checkoutUrl).pathname.split("/").at(-1);
    return {id, authority, payment:payments.get(authority), receipt:result.body};
  }
  return {pool, serve, account, api, open, path, requests, options, payments, gateway};
}

test("subscription term uses the Tehran civil date and clamps to the last Persian day of the target month", () => {
  const days = (at, months=2) => subscriptionCalendarDays(new Date(at), months);
  assert.equal(days("2024-09-21T09:00:00Z"), 60); // Shahrivar 31 to Aban 30
  assert.equal(days("2024-01-20T09:00:00Z"), 59); // Esfand 29
  assert.equal(days("2025-01-19T09:00:00Z"), 60); // leap Esfand 30
  assert.equal(days("2025-03-20T20:30:00Z"), 62); // Farvardin 1 in Tehran
  assert.equal(days("2025-03-20T20:29:59Z"), 61);
  assert.throws(() => days("2025-01-19T09:00:00Z",0));
  assert.equal(configuredGateway({}), null);
});

test("checkout locks the server quote, reuses one PSP authority, and keeps financial history private", async t => {
  const {pool,serve,account,api,path,requests,options} = await fixture(t);
  const owner=await account(), other=await account(), finance=await account("finance_admin"), coach=await account("coach");
  const id=randomUUID(), p=path(id);
  const off = await serve(null);
  const catalog=await api(null,"/billing/plans","GET",undefined,off);
  assert.deepEqual(catalog.body, {plans:[
    {plan:"pro",amountToman:365000,months:2},{plan:"plus",amountToman:1365000,months:2}], checkoutAvailable:false});
  assert.equal((await api(owner,p,"PUT",{plan:"pro"},off)).status,503);
  assert.equal((await api(null,p,"PUT",{plan:"pro"})).status,401);
  assert.equal((await api(owner,p,"PUT",{plan:"pro",amount:10})).status,400);
  assert.equal((await api(owner,p,"PUT",{plan:"basic"})).status,400);
  options.openFailure=true;
  assert.equal((await api(owner,p,"PUT",{plan:"pro"})).status,503);
  assert.equal((await api(owner,p)).body.status,"created");
  options.openFailure=false;
  // Model an order quoted at an older catalogue price without editing the shared product table.
  await pool.query("UPDATE winext.subscription_orders SET amount_rial=3600000 WHERE id=$1",[id]);
  const returned=await Promise.all([1,2,3].map(()=>api(owner,p,"PUT",{plan:"pro"})));
  assert.ok(returned.every(r=>r.status===200 && r.body.amountToman===360000));
  assert.equal(new Set(returned.map(r=>r.body.checkoutUrl)).size,1);
  assert.equal(requests.filter(r=>r.body.amount===3600000).length,1);
  assert.equal((await api(owner,p,"PUT",{plan:"plus"})).status,409);
  assert.equal((await api(other,p,"PUT",{plan:"pro"})).status,404);
  assert.equal((await api(other,p)).status,404);
  assert.equal((await api(other,p+"/verify","POST")).status,404);
  assert.equal((await api(finance,p+"/verify","POST")).status,404);
  assert.equal((await api(owner,"/me/membership")).body.plan,"basic");
  assert.equal((await api(other,"/billing/orders")).body.orders.length,0);
  assert.equal((await api(owner,"/billing/orders")).body.orders[0].id,id);
  assert.equal((await api(coach,"/admin/billing/orders")).status,403);
  const history=await api(finance,"/admin/billing/orders");
  assert.equal(history.status,200);
  assert.ok(history.body.orders.some(o=>o.id===id && o.authority===undefined && o.merchantKey===undefined));
  assert.equal((await api(owner,"/billing/orders?before=bad")).status,400);
  await pool.query(`INSERT INTO winext.subscription_orders (id,user_id,plan,amount_rial,months,mode,merchant_key)
    SELECT gen_random_uuid(),o.user_id,o.plan,o.amount_rial,o.months,o.mode,o.merchant_key
    FROM winext.subscription_orders o CROSS JOIN generate_series(1,50) WHERE o.id=$1`,[id]);
  const firstPage=(await api(owner,"/billing/orders")).body;
  const lastPage=(await api(owner,"/billing/orders?before="+firstPage.nextBefore)).body;
  assert.equal(firstPage.orders.length,50);
  assert.deepEqual(lastPage.orders.map(item=>item.id),[id]);
  assert.equal(lastPage.nextBefore,null);
  await assert.rejects(bindBillingMode(pool,"live"),{message:"payment_environment_mismatch"});
});

test("callback verifies stored amount and order, recovers a lost PSP reply, and grants once across replays", async t => {
  const {pool, account, api, open, path, requests} = await fixture(t);
  const user=await account(), first=await open(user), second=await open(user,"plus");
  const now=Date.now();
  await transaction(pool,db=>recordPaidPeriod(db,randomUUID(),user.id,{
    plan:"plus",startsAt:new Date(now-10*86400000),endsAt:new Date(now-5*86400000)}));
  const callback=(id,auth,status="OK") => api(null,"/billing/callback/"+id+"?Authority="+auth+"&Status="+status);
  assert.equal((await callback(first.id,second.authority)).status,404);
  assert.equal((await callback(first.id,first.authority,"anything")).status,400);
  assert.equal((await callback(first.id,first.authority)).status,200);
  assert.equal((await api(user,path(first.id))).body.status,"unpaid");
  assert.equal((await api(user,"/me/membership")).body.plan,"basic");
  second.payment.approved=true; second.payment.badEcho=true;
  assert.equal((await api(user,path(second.id)+"/verify","POST")).body.error,"payment_mismatch");
  first.payment.approved=true; first.payment.loseReply=true; first.payment.omitReference=true;
  assert.equal((await callback(first.id,first.authority)).status,503);
  assert.equal((await api(user,"/me/membership")).body.plan,"basic");
  const verified=await Promise.all([callback(first.id,first.authority,"NOK"),
    api(user,path(first.id)+"/verify","POST"),callback(first.id,first.authority)]);
  assert.ok(verified.every(r=>r.status===200));
  const receipt=(await api(user,path(first.id))).body;
  assert.equal(receipt.status,"paid"); assert.equal(receipt.bankReference,null);
  assert.equal(receipt.startsAt,receipt.paidAt);
  assert.ok(verified[0].body.includes("ثبت شد") && !verified[0].body.includes(user.id));
  assert.equal((await api(user,"/me/membership")).body.plan,"pro");
  const n=requests.length;
  assert.equal((await api(user,path(first.id),"PUT",{plan:"pro"})).body.checkoutUrl,null);
  await callback(first.id,first.authority);
  assert.equal(requests.length,n);
  const count=await pool.query("SELECT count(*)::int AS n FROM winext.subscription_periods WHERE user_id=$1",[user.id]);
  assert.equal(count.rows[0].n,2); // One expired grant and exactly one new purchase.
  assert.equal((await api(user,path(second.id))).body.status,"review");
});

test("concurrent paid orders append periods without losing time; a duplicated bank receipt rolls back the grant", async t => {
  const {pool,account,api,open,path} = await fixture(t);
  const user=await account(), now=Date.now(), previousEnd=new Date(now+5*86400000);
  await transaction(pool,db=>recordPaidPeriod(db,randomUUID(),user.id,{
    plan:"pro",startsAt:new Date(now-86400000),endsAt:previousEnd}));
  const a=await open(user,"plus"), b=await open(user);
  a.payment.approved=true; b.payment.approved=true;
  const verify=order=>api(user,path(order.id)+"/verify","POST");
  const receipts=await Promise.all([verify(a),verify(b)]);
  assert.ok(receipts.every(r=>r.status===200 && r.body.status==="paid" && r.body.bankReference));
  const periods=receipts.map(r=>r.body).sort((x,y)=>x.startsAt.localeCompare(y.startsAt));
  assert.equal(periods[0].startsAt,previousEnd.toISOString());
  assert.equal(periods[0].endsAt,periods[1].startsAt);
  assert.equal((await api(user,"/me/membership")).body.plan,"pro");
  const collision=await open(user); collision.payment.approved=true; collision.payment.ref=a.payment.ref;
  assert.equal((await verify(collision)).body.error,"payment_reference_conflict");
  assert.equal((await api(user,path(collision.id))).body.status,"review");
  collision.payment.omitReference=true;
  assert.equal((await verify(collision)).body.error,"payment_reference_conflict");
  const {rows}=await pool.query("SELECT count(*)::int AS n FROM winext.subscription_periods WHERE user_id=$1",[user.id]);
  assert.equal(rows[0].n,3);
  collision.payment.ref="900001"; collision.payment.omitReference=false;
  assert.equal((await verify(collision)).body.status,"paid"); // Corrected, distinct PSP reference.
});

test("two workers recover a missing browser return and leave an ongoing checkout usable", async t => {
  const {pool, account, api, open, path, gateway, requests}=await fixture(t);
  const user=await account(), paid=await open(user), waiting=await open(user,"plus");
  paid.payment.approved=true;
  await pool.query(`UPDATE winext.subscription_orders SET next_check_at=now()-interval '1 minute'
    WHERE id=ANY($1::uuid[])`,[[paid.id,waiting.id]]);
  await Promise.all([reconcilePayments(pool,gateway),reconcilePayments(pool,gateway)]);
  assert.equal((await api(user,path(paid.id))).body.status,"paid");
  assert.equal((await api(user,"/me/membership")).body.plan,"pro");
  assert.equal((await api(user,path(waiting.id))).body.status,"pending");
  assert.equal((await api(user,path(waiting.id),"PUT",{plan:"plus"})).body.checkoutUrl,waiting.receipt.checkoutUrl);
  assert.equal(requests.filter(r=>r.body.authority===paid.authority).length,1);
  const {rows}=await pool.query("SELECT next_check_at FROM winext.subscription_orders WHERE id=$1",[paid.id]);
  assert.equal(rows[0].next_check_at,null);
  await pool.query(`UPDATE winext.subscription_orders SET opened_at=now()-interval '25 hours',
    next_check_at=now()-interval '1 minute' WHERE id=$1`,[waiting.id]);
  await reconcilePayments(pool,gateway);
  assert.equal((await api(user,path(waiting.id))).body.status,"unpaid");
});
