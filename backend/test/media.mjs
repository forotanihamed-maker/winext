import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { createPool } from "../src/db.ts";
import { sha256 } from "../src/identity.ts";
import { validateDuration } from "../src/media-policy.ts";
import { configuredMedia, localMediaStore } from "../src/media-store.ts";
import { purgeMedia } from "../src/media.ts";
import { recordPaidPeriod } from "../src/membership.ts";
import { migrate } from "../src/migrate.ts";
import { createApi } from "../src/server.ts";
import { transaction } from "../src/transaction.ts";

const execute = promisify(execFile);
const ffmpeg = process.env.WINEXT_FFMPEG || "ffmpeg";
const day = 86_400_000;
const media = (id) => "/media/" + id;
const challenge = (id, action) => "/membership/public-challenges/" + id + "/" + action;
const cookie = (user) => ({ cookie: "__Secure-winext_session=" + user.token });
const hash = (data) => createHash("sha256").update(data).digest("hex");

async function sample(directory, extension, seconds) {
  const file = join(directory, randomUUID() + "." + extension);
  const args = ["-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=32x32:r=1"];
  if (seconds) args.push("-t", String(seconds), "-c:v", extension === "webm" ? "libvpx" : "mpeg4");
  else args.push("-frames:v", "1");
  await execute(ffmpeg, [...args, "-threads", "1", file], { windowsHide: true, timeout: 30000 });
  return readFile(file);
}

async function fixture(t, wrapStore = (store) => store) {
  assert.ok(process.env.TEST_DATABASE_URL, "Use a dedicated test database");
  const directory = await mkdtemp(join(tmpdir(), "winext-private-media-test-"));
  const pool = createPool(process.env.TEST_DATABASE_URL);
  const store = wrapStore(localMediaStore(join(directory, "bucket")));
  const users = [];
  await migrate(pool);
  const server = createApi(pool, undefined, {}, null, { store, ffmpeg }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    try {
      await new Promise((resolve) => server.close(resolve));
      await pool.query("DELETE FROM winext.personal_challenges WHERE owner_id=ANY($1::uuid[])", [users]);
      await pool.query(`DELETE FROM winext.public_challenges WHERE challenge_id IN
        (SELECT challenge_id FROM winext.public_challenge_reservations WHERE owner_id=ANY($1::uuid[]))`, [users]);
      await pool.query("DELETE FROM winext.media_assets WHERE owner_id=ANY($1::uuid[])", [users]);
      await pool.query("DELETE FROM winext.public_challenge_reservations WHERE owner_id=ANY($1::uuid[])", [users]);
      await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])", [users]);
    } finally {
      await pool.end();
      await rm(directory, { force: true, recursive: true });
    }
  });
  async function account(role = "user") {
    const id = randomUUID(),
      token = randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO winext.users(id,role,created_at) VALUES($1,$2,now()-interval '30 days')", [id, role]);
    users.push(id);
    await pool.query(
      "INSERT INTO winext.sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
      [sha256(token), id]
    );
    return { id, token };
  }
  function api(user, path, method = "GET", data, headers = {}) {
    const binary = Buffer.isBuffer(data);
    return fetch("http://127.0.0.1:" + server.address().port + path, {
      method,
      headers: {
        ...(user && { authorization: "Bearer " + user.token }),
        ...(data !== undefined && !binary && { "content-type": "application/json" }),
        ...headers
      },
      body: binary ? data : JSON.stringify(data)
    });
  }
  async function reserve(user, data, contentType, purpose, id = randomUUID()) {
    const spec = { purpose, contentType, byteSize: data.length, sha256: hash(data) };
    const result = await api(user, media(id), "PUT", spec);
    assert.equal(result.status, 200, await result.clone().text());
    const { upload } = await result.json();
    return { id, path: media(id), spec, upload };
  }
  async function stage(user, data, contentType, purpose) {
    const entry = await reserve(user, data, contentType, purpose);
    assert.equal((await api(user, entry.upload.path, "PUT", data, { "content-type": contentType })).status, 204);
    return entry;
  }
  async function grant(user) {
    const id = randomUUID(),
      now = Date.now();
    await transaction(pool, (db) =>
      recordPaidPeriod(db, id, user.id, { plan: "pro", startsAt: new Date(now - day), endsAt: new Date(now + 5 * day) })
    );
    return id;
  }
  return { directory, pool, store, account, api, reserve, stage, grant };
}

test("public challenge revisions, moderation, membership, release dates and logo design", async t => {
  const { directory, pool, account, api, grant, stage } = await fixture(t);
  const [owner, member, admin, stranger] = await Promise.all([account("admin"), account(), account("content_admin"), account()]);
  await Promise.all([grant(owner),grant(member)]);
  const video = await sample(directory,"mp4",2), png = await sample(directory,"png");
  async function ready(who,purpose) {
    const image = purpose === "challenge_logo";
    const entry = await stage(who,image ? png : video,image ? "image/png" : "video/mp4",purpose);
    assert.equal((await api(who,entry.path+"/complete","POST")).status,200);
    return entry.id;
  }
  async function check(user,path,status=200,body) {
    const response = await api(user,path,body ? "PUT" : "GET",body);
    const data = await response.json();
    assert.equal(response.status,status,JSON.stringify(data));
    return data;
  }
  const introId = await ready(owner,"challenge_intro"), first = await ready(owner,"challenge_lesson");
  const second = await ready(owner,"challenge_lesson"), logoId = await ready(owner,"challenge_logo");
  const designed = await ready(admin,"challenge_logo");
  const id = randomUUID(), catalogue="/public-challenges", detail=catalogue+"/"+id;
  const save="/me"+detail, review="/admin"+detail+"/review";
  const spec = { title:"تمرین صبح",category:"ورزش",introId,logoId,logoRequested:false,revision:0,months:3,
    startsAt:new Date(Date.now()-60000).toISOString(),
    lessons:[{ title:"اول",videoId:first,exercises:[{title:"شنا",format:"video",count:2}] },
      { title:"دوم",videoId:second,exercises:[] }] };
  await check(stranger,save,403,spec);
  await check(owner,save,403,{...spec,months:12});
  await check(owner,save,400,{...spec,lessons:[]});
  await check(owner,save,400,{...spec,logoRequested:true});
  await check(owner,save,422,{...spec,logoId:designed});
  await check(owner,save,422,{...spec,introId:second,lessons:spec.lessons.slice(0,1)});
  await check(owner,save,400,{...spec,lessons:[spec.lessons[0],spec.lessons[0]]});
  await check(owner,save,400,{...spec,lessons:[{...spec.lessons[0],exercises:[{title:"x",format:"photo",count:8}]}]});
  assert.equal((await check(owner,"/me/membership")).quotas.publicChallenges.used,0);
  const submits = await Promise.all([check(owner,save,200,spec),check(owner,save,200,spec)]);
  assert.deepEqual(submits,[{id,revision:1},{id,revision:1}]);
  assert.equal((await check(owner,"/me/membership")).quotas.publicChallenges.used,1);
  const listed = async user => (await check(user,catalogue)).items.find(item=>item.id===id);
  assert.equal(await listed(member),undefined);
  assert.equal((await listed(admin)).reviewer,true);
  assert.equal((await check(admin,detail)).lessons.length,2);
  await check(member,detail,404);
  await check(member,challenge(id,"join"),404,{});
  const head = async (user,file) => (await api(user,media(file)+"/content","HEAD")).status;
  assert.equal(await head(stranger,introId),404);
  assert.equal(await head(admin,first),200);
  assert.equal((await api(owner,media(first),"DELETE")).status,409);
  assert.equal((await api(owner,media(first)+"/submission","DELETE")).status,409);
  await check(admin,challenge(id,"decision"),409,{decision:"approved"});
  const approve={revision:1,decision:"approved"};
  await check(member,review,403,approve);
  await check(owner,review,403,approve);
  await check(admin,review,400,{revision:1,decision:"changes_requested"});
  await check(admin,review,200,{revision:1,decision:"changes_requested",note:"تغییر لوگو"});
  assert.equal((await check(owner,detail)).note,"تغییر لوگو");
  assert.equal(await head(admin,first),404);
  assert.equal((await check(owner,"/me/membership")).quotas.publicChallenges.used,0);
  await check(owner,save,409,{...spec,title:"تغییر"});
  await check(owner,save,200,{...spec,revision:1,logoId:null,logoRequested:true});
  await check(admin,review,409,approve);
  await check(admin,review,422,{...approve,revision:2});
  await check(admin,review,422,{...approve,revision:2,logoId});
  const publish={...approve,revision:2,logoId:designed};
  await Promise.all([check(admin,review,200,publish),check(admin,review,200,publish)]);
  await check(admin,review,409,{revision:2,decision:"rejected",note:"نه"});
  assert.equal((await listed(member)).status,"approved");
  assert.equal((await check(member,detail)).lessons.length,0);
  assert.equal(await head(member,introId),200);
  assert.equal(await head(stranger,designed),200);
  assert.equal(await head(admin,second),404);
  assert.equal(await head(member,first),404);
  await check(member,challenge(id,"join"),200,{});
  assert.equal((await check(member,detail)).lessons[0].exercises[0].count,2);
  assert.equal(await head(member,first),200);
  assert.equal(await head(member,second),404);
  assert.equal((await check(owner,detail)).access.coach.participantCount,1);
  assert.equal((await api(admin,media(second)+"/publication","DELETE")).status,409);
  await pool.query("UPDATE winext.public_challenges SET expires_at=now()-interval '1 second' WHERE challenge_id=$1",[id]);
  assert.equal(await listed(member),undefined);
  await check(member,detail,404);
  await check(stranger,challenge(id,"invitation"),404,{});
  assert.equal((await check(owner,detail)).status,"expired");
  assert.equal(await head(member,introId),404);
  assert.equal((await api(owner,media(first),"DELETE")).status,204);
  const another = randomUUID();
  const later = { ...spec, introId:await ready(owner,"challenge_intro"), lessons:[
    { title:"جلسه",videoId:await ready(owner,"challenge_lesson"),exercises:[] },
  ] };
  await check(owner,"/me/public-challenges/"+another,200,later);
  const finalReview = "/admin/public-challenges/"+another+"/review";
  const decisions=await Promise.all(["rejected","changes_requested"].map(decision=>
    api(admin,finalReview,"PUT",{decision,revision:1,note:"تصویر نامناسب"})));
  assert.deepEqual(decisions.map(r=>r.status).sort(),[200,409]);
  const reviewed=await check(owner,"/public-challenges/"+another);
  assert.ok(["rejected","changes_requested"].includes(reviewed.status));
  assert.equal((await check(owner,"/me/membership")).quotas.publicChallenges.used,1);
  if (reviewed.status==="changes_requested") {
    await check(owner,"/me/public-challenges/"+another,200,{...later,revision:1});
    await check(admin,finalReview,200,{decision:"rejected",revision:2,note:"تصویر نامناسب"});
  }
  const terminal=await check(owner,"/public-challenges/"+another);
  assert.equal(terminal.status,"rejected");
  await check(owner,"/me/public-challenges/"+another,409,{...later,revision:terminal.revision});
  assert.equal((await api(owner,media(later.introId),"DELETE")).status,204);
  await transaction(pool,db=>recordPaidPeriod(db,randomUUID(),stranger.id,
    {plan:"plus",startsAt:new Date(Date.now()-day),endsAt:new Date(Date.now()+day)}));
  const yearlyId=randomUUID();
  const yearly={...spec,months:12,logoId:await ready(stranger,"challenge_logo"),
    introId:await ready(stranger,"challenge_intro"),startsAt:new Date(Date.now()+day).toISOString(),
    lessons:[{ title:"جلسه",videoId:await ready(stranger,"challenge_lesson"),exercises:[] }]};
  await check(stranger,"/me/public-challenges/"+yearlyId,200,yearly);
  await check(admin,"/admin/public-challenges/"+yearlyId+"/review",200,approve);
  const future=await check(member,"/public-challenges/"+yearlyId);
  assert.ok([365,366].includes((Date.parse(future.expiresAt)-Date.parse(future.startsAt))/day));
  await check(member,challenge(yearlyId,"join"),200,{});
  assert.equal(await head(member,yearly.introId),200);
  assert.equal(await head(member,yearly.lessons[0].videoId),404);
});

test("personal challenge support can only read the explicitly sent, unreviewed revision", async t => {
  const { directory, account, api, stage } = await fixture(t);
  const [owner, other, support, content] = await Promise.all([account(), account(), account("support_admin"), account("content_admin")]);
  const logo = await stage(owner, await sample(directory, "png"), "image/png", "challenge_logo");
  const video = await stage(owner, await sample(directory, "mp4", 180), "video/mp4", "souvenir");
  const long = await stage(owner, await sample(directory, "mp4", 181), "video/mp4", "souvenir");
  assert.equal((await api(owner, long.path + "/complete", "POST")).status, 422);
  const path = "/me/personal-challenges/" + randomUUID();
  const queue = "/admin/personal-challenges";
  const review = path.replace("/me/", "/admin/") + "/review";
  const data = { goal:"آرامش", rules:"هر روز", category:"آرامش درونی", level:"مبتدی", days:7, logoId:logo.id, souvenirId:video.id };
  assert.equal((await api(owner,path,"PUT",data)).status,422);
  for (const file of [logo,video]) assert.equal((await api(owner,file.path+"/complete","POST")).status,200);
  assert.equal((await api(other,path,"PUT",data)).status,422);
  assert.equal((await api(owner,path,"PUT",{...data,logoId:video.id,souvenirId:logo.id})).status,422);
  assert.equal((await api(owner,path,"PUT",{...data,souvenirId:long.id})).status,422);
  assert.equal((await api(owner,path,"PUT",{...data,logoId:null,sendToSupport:true})).status,400);
  const saved = await (await api(owner,path,"PUT",data)).json();
  assert.equal(saved.status,"private");
  assert.equal((await api(owner,logo.path+"/submission","PUT",{challengeId:randomUUID()})).status,409);
  const file = video.path + "/content";
  assert.equal((await api(support,file)).status,404);
  assert.equal((await api(content,queue)).status,403);
  const send = {...data,revision:saved.revision,sendToSupport:true};
  const [sent,again] = await Promise.all([1,2].map(async()=> (await api(owner,path,"PUT",send)).json()));
  assert.equal(sent.status,"submitted");
  assert.deepEqual(sent,again);
  assert.equal(sent.revision,2);
  assert.ok((await (await api(support,queue)).json()).items.some(x=>x.id===saved.id));
  assert.equal((await api(support,file,"GET",undefined,{range:"bytes=0-1"})).status,206);
  assert.equal((await api(support,logo.path+"/content","HEAD")).status,200);
  for(const user of [other,content,null]) assert.equal((await api(user,file)).status,user?404:401);
  assert.equal((await api(owner,review,"PUT",{revision:2})).status,403);
  assert.equal((await api(owner,path,"PUT",{...data,revision:2})).status,200);
  assert.equal((await api(support,review,"PUT",{revision:2})).status,404);
  assert.equal((await api(support,file)).status,404);
  assert.equal((await api(owner,path,"PUT",send)).status,409);
  const newSend = {...send,revision:3};
  assert.equal((await api(owner,path,"PUT",newSend)).status,200);
  assert.equal((await api(support,review,"PUT",{revision:2})).status,404);
  for(let i=0;i<2;i++) assert.equal((await api(support,review,"PUT",{revision:4})).status,200);
  assert.equal((await (await api(owner,path,"PUT",newSend)).json()).status,"reviewed");
  assert.equal((await api(support,file)).status,404);
  assert.equal((await api(owner,file,"HEAD")).status,200);
  assert.equal((await api(owner,path,"PUT",{...newSend,revision:4,goal:"هدف دوم"})).status,200);
  assert.equal((await api(owner,logo.path,"DELETE")).status,204);
  assert.equal((await api(support,file)).status,404);
  const changed = await (await api(owner,path)).json();
  assert.equal(changed.logoId,null);
  assert.equal(changed.status,"private");
});

test("private photo: real sessions, repeated completion, no shared URL and correct byte ranges", async (t) => {
  const { directory, account, api, stage } = await fixture(t);
  const [owner, other, reviewer] = await Promise.all([account(), account("coach"), account("content_admin")]);
  const data = await sample(directory, "png");
  const file = await stage(owner, data, "image/png", "exercise_report");
  const content = file.path + "/content";
  assert.equal((await api(owner, content)).status, 409);
  assert.deepEqual((await (await api(owner, "/me/media")).json()).items, []);
  assert.deepEqual(
    (await Promise.all([1, 2].map(() => api(owner, file.path + "/complete", "POST")))).map((r) => r.status),
    [200, 200]
  );
  const finished = await (await api(owner, file.path, "PUT", file.spec)).json();
  assert.equal(finished.upload, null);
  assert.equal(finished.contentPath, content);
  assert.deepEqual(
    (await (await api(owner, "/me/media")).json()).items.map((x) => x.id),
    [file.id]
  );
  assert.equal((await api(null, "/me/media")).status, 401);
  assert.deepEqual((await (await api(other, "/me/media")).json()).items, []);
  assert.deepEqual((await (await api(owner, "/me/media?before=" + file.id)).json()).items, []);
  assert.equal((await api(owner, "/me/media?ownerId=" + other.id)).status, 400);
  assert.equal((await api(owner, file.path, "PUT", { ...file.spec, purpose: "performance_photo" })).status, 409);
  assert.equal((await api(other, file.path, "PUT", file.spec)).status, 404);
  assert.equal((await api(null, content)).status, 401);
  for (const actor of [other, reviewer]) {
    assert.equal((await api(actor, content)).status, 404);
    assert.equal((await api(actor, file.path)).status, 404);
    assert.equal((await api(actor, content, "HEAD", undefined, { range: "bytes=0-4" })).status, 404);
    assert.equal((await api(actor, file.path, "DELETE")).status, 404);
  }
  assert.equal((await api(owner, file.path + "/submission", "PUT", { challengeId: randomUUID() })).status, 403);
  const full = await api(null, content, "GET", undefined, cookie(owner));
  assert.equal(full.headers.get("content-type"), "image/png");
  assert.equal(full.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), data);
  assert.equal((await api(null, file.path, "DELETE", undefined, cookie(owner))).status, 401);
  const head = await api(owner, content, "HEAD");
  assert.equal(Number(head.headers.get("content-length")), data.length);
  assert.equal((await head.arrayBuffer()).byteLength, 0);
  for (const [range, begin, end] of [
    ["bytes=1-7", 1, 7],
    ["bytes=-7", data.length - 7, data.length - 1]
  ]) {
    const part = await api(owner, content, "GET", undefined, { range });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), "bytes " + begin + "-" + end + "/" + data.length);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), data.subarray(begin, end + 1));
  }
  const bad = await api(owner, content, "GET", undefined, { range: "bytes=" + data.length + "-" });
  assert.equal(bad.status, 416);
  assert.equal(bad.headers.get("content-range"), "bytes */" + data.length);
  assert.equal((await api(owner, file.path, "DELETE")).status, 204);
  assert.equal((await api(owner, file.path, "DELETE")).status, 204);
  assert.equal((await api(owner, content)).status, 404);
  assert.deepEqual((await (await api(owner, "/me/media")).json()).items, []);
});

test("challenge video: submission, review, publication, membership expiry and revocation", async (t) => {
  const { directory, pool, account, api, grant, stage } = await fixture(t);
  const [owner, member, reviewer, other] = await Promise.all([
    account(),
    account(),
    account("content_admin"),
    account()
  ]);
  await grant(owner);
  const period = await grant(member),
    challengeId = randomUUID();
  const file = await stage(owner, await sample(directory, "mp4", 2), "video/mp4", "challenge_lesson");
  const content = file.path + "/content",
    submit = file.path + "/submission",
    publish = file.path + "/publication";
  const ready = await (await api(owner, file.path + "/complete", "POST")).json();
  assert.equal(ready.durationMs, 2000);
  assert.equal((await api(reviewer, content)).status, 404);
  assert.equal((await api(owner, challenge(challengeId, "reservation"), "PUT")).status, 200);
  assert.equal((await api(other, submit, "PUT", { challengeId })).status, 404);
  assert.equal((await api(owner, submit, "PUT", { challengeId: randomUUID() })).status, 404);
  assert.equal((await api(owner, submit, "PUT", { challengeId })).status, 204);
  assert.equal((await api(reviewer, content, "HEAD")).status, 200);
  const window = {
    availableFrom: new Date(Date.now() - day).toISOString(),
    availableUntil: new Date(Date.now() + day).toISOString()
  };
  assert.equal((await api(member, content)).status, 404);
  assert.equal((await api(owner, publish, "PUT", window)).status, 403);
  assert.equal((await api(reviewer, publish, "PUT", window)).status, 409);
  assert.equal((await api(reviewer, challenge(challengeId, "decision"), "PUT", { decision: "approved" })).status, 200);
  assert.equal((await api(member, challenge(challengeId, "join"), "PUT")).status, 200);
  assert.equal(
    (await api(reviewer, publish, "PUT", { ...window, availableUntil: new Date(Date.now() + 100 * day).toISOString() }))
      .status,
    400
  );
  assert.equal(
    (
      await api(reviewer, publish, "PUT", {
        availableFrom: new Date(Date.now() + day).toISOString(),
        availableUntil: new Date(Date.now() + 2 * day).toISOString()
      })
    ).status,
    204
  );
  assert.equal((await api(member, content)).status, 404);
  assert.equal((await api(reviewer, publish, "PUT", window)).status, 204);
  assert.equal((await api(other, content)).status, 404);
  assert.equal((await api(member, content, "GET", undefined, { range: "bytes=0-9" })).status, 206);
  await pool.query("UPDATE winext.subscription_periods SET ends_at=clock_timestamp() WHERE id=$1", [period]);
  assert.equal((await api(member, content, "HEAD")).status, 404);
  await grant(member);
  assert.equal((await api(member, content, "HEAD")).status, 200);
  assert.equal((await api(reviewer, publish, "DELETE")).status, 204);
  assert.equal((await api(member, content)).status, 404);
  assert.equal((await api(owner, submit, "DELETE")).status, 204);
  assert.equal((await api(reviewer, content)).status, 404);
});

test("rejects oversized, mismatched and malformed media and checks the actual duration of a video", async (t) => {
  const { directory, account, api, reserve, stage } = await fixture(t);
  const owner = await account(),
    png = await sample(directory, "png");
  const file = await reserve(owner, png, "image/png", "performance_photo");
  for (const [change, status] of [
    [{ byteSize: 12 * 1024 * 1024 + 1 }, 413],
    [{ contentType: "text/html" }, 415],
    [{ sha256: "bad" }, 400]
  ]) {
    assert.equal((await api(owner, media(randomUUID()), "PUT", { ...file.spec, ...change })).status, status);
  }
  assert.equal((await api(owner, file.upload.path, "PUT", png, { "content-type": "image/jpeg" })).status, 415);
  assert.equal(
    (await api(owner, file.upload.path, "PUT", Buffer.alloc(png.length), { "content-type": "image/png" })).status,
    422
  );
  assert.equal((await api(owner, file.path + "/complete", "POST")).status, 409);
  for (const [bytes, mime, expected] of [
    [png, "image/jpeg", 415],
    [png.subarray(0, -12), "image/png", 422]
  ]) {
    const invalid = await stage(owner, bytes, mime, "performance_photo");
    assert.equal((await api(owner, invalid.path + "/complete", "POST")).status, expected);
    assert.equal((await api(owner, invalid.path + "/content")).status, 409);
  }
  for (const [ext, type, purpose, sec] of [
    ["jpg", "image/jpeg", "challenge_logo"],
    ["webp", "image/webp", "performance_photo"],
    ["webm", "video/webm", "souvenir", 2],
    ["mov", "video/quicktime", "exercise_report", 2]
  ]) {
    const item = await stage(owner, await sample(directory, ext, sec), type, purpose);
    const r = await api(owner, item.path + "/complete", "POST");
    assert.equal(r.status, 200, await r.text());
  }
  for (const [purpose, seconds] of [
    ["challenge_intro", 120],
    ["challenge_lesson", 900],
    ["souvenir", 180]
  ]) {
    validateDuration(purpose, seconds * 1000);
    assert.throws(() => validateDuration(purpose, seconds * 1000 + 1), { message: "media_too_long" });
    for (const length of [seconds, seconds + 1]) {
      const item = await stage(owner, await sample(directory, "mp4", length), "video/mp4", purpose);
      const r = await api(owner, item.path + "/complete", "POST");
      const result = await r.json();
      assert.equal(r.status, length === seconds ? 200 : 422, JSON.stringify(result));
      if (length === seconds) assert.equal(result.durationMs, seconds * 1000);
      else assert.equal(result.error, "media_too_long");
    }
  }
});

test("storage failure is recoverable, revoked data stays private and abandoned uploads are reclaimed", async (t) => {
  let failPromotion = true,
    failRemoval = true;
  const { directory, pool, store, account, api, stage } = await fixture(t, (disk) => ({
    ...disk,
    async write(key, ...args) {
      await disk.write(key, ...args);
      if (key.startsWith("objects/") && failPromotion) {
        failPromotion = false;
        throw new Error("storage interrupted");
      }
    },
    async remove(key) {
      if (key.startsWith("objects/") && failRemoval) {
        failRemoval = false;
        throw new Error("storage temporarily unavailable");
      }
      await disk.remove(key);
    }
  }));
  const owner = await account(),
    bytes = await sample(directory, "png");
  const item = await stage(owner, bytes, "image/png", "performance_photo");
  assert.equal((await api(owner, item.path + "/complete", "POST")).status, 503);
  assert.equal((await api(owner, item.path + "/content")).status, 409);
  assert.equal((await api(owner, item.path + "/complete", "POST")).status, 200);
  assert.equal((await api(owner, item.path, "DELETE")).status, 503);
  assert.equal((await api(owner, item.path + "/content")).status, 404);
  assert.equal((await api(owner, item.path, "DELETE")).status, 204);
  const abandoned = await stage(owner, bytes, "image/png", "exercise_report");
  await pool.query("UPDATE winext.media_assets SET upload_until=now()-interval '2 hours' WHERE id=ANY($1::uuid[])", [
    [item.id, abandoned.id]
  ]);
  assert.equal((await api(owner, abandoned.path + "/complete", "POST")).status, 410);
  await purgeMedia(pool, store, item.id);
  await purgeMedia(pool, store, abandoned.id);
  assert.deepEqual(await readdir(join(directory, "bucket", "objects")), []);
  assert.deepEqual(await readdir(join(directory, "bucket", "stage")), []);
  assert.equal((await api(owner, abandoned.path)).status, 404);
});

test("direct upload policy signs exactly one temporary key, MIME, size and expiry", () => {
  const credentials = {
    WINEXT_MEDIA_STORE: "s3",
    WINEXT_S3_ENDPOINT: "https://storage.example.test",
    WINEXT_S3_BUCKET: "winext-tests",
    WINEXT_S3_REGION: "us-east-1",
    WINEXT_S3_ACCESS_KEY: "example-access",
    WINEXT_S3_SECRET_KEY: "test-only-signing-key",
    WINEXT_S3_SESSION_TOKEN: "temporary-test-token"
  };
  const { store } = configuredMedia(credentials);
  const key = "stage/" + randomUUID(),
    ends = new Date(Date.now() + 600000);
  const form = store.form(
    key,
    { purpose: "performance_photo", byteSize: 103, sha256: "0".repeat(64), contentType: "image/jpeg" },
    ends
  );
  const fields = form.fields,
    date = fields["x-amz-date"].slice(0, 8);
  assert.equal(form.url, "https://storage.example.test/winext-tests");
  assert.equal(form.method, "POST");
  const signatureKey = [date, credentials.WINEXT_S3_REGION, "s3", "aws4_request"].reduce(
    (previous, part) => createHmac("sha256", previous).update(part).digest(),
    Buffer.from("AWS4" + credentials.WINEXT_S3_SECRET_KEY)
  );
  assert.equal(fields["x-amz-signature"], createHmac("sha256", signatureKey).update(fields.policy).digest("hex"));
  const policy = JSON.parse(Buffer.from(fields.policy, "base64").toString());
  assert.equal(policy.expiration, ends.toISOString());
  assert.deepEqual(policy.conditions, [
    { bucket: "winext-tests" },
    { key },
    { "Content-Type": "image/jpeg" },
    { "x-amz-algorithm": "AWS4-HMAC-SHA256" },
    { "x-amz-credential": "example-access/" + date + "/us-east-1/s3/aws4_request" },
    { "x-amz-date": fields["x-amz-date"] },
    { "x-amz-security-token": "temporary-test-token" },
    ["content-length-range", 103, 103]
  ]);
  assert.equal(JSON.stringify(form).includes(credentials.WINEXT_S3_SECRET_KEY), false);
});

test(
  "private S3 bucket: signed browser POST, verified promotion, sealed reads, range and erasure",
  {
    skip: !process.env.WINEXT_TEST_S3_ENDPOINT && "Set WINEXT_TEST_S3_* for a dedicated private test bucket"
  },
  async (t) => {
    const config = { WINEXT_MEDIA_STORE: "s3" };
    for (const suffix of ["ENDPOINT", "BUCKET", "REGION", "ACCESS_KEY", "SECRET_KEY", "SESSION_TOKEN"]) {
      config["WINEXT_S3_" + suffix] = process.env["WINEXT_TEST_S3_" + suffix];
    }
    const { directory, pool, store, account, api, reserve } = await fixture(t, () => configuredMedia(config).store);
    const owner = await account(),
      other = await account(),
      bytes = await sample(directory, "jpg");
    const item = await reserve(owner, bytes, "image/jpeg", "performance_photo");
    const stageKey = item.upload.fields.key;
    assert.match(stageKey, /^stage\/[a-f0-9-]+$/);
    t.after(() => store.remove(stageKey));
    const post = async (data) => {
      const body = new FormData();
      for (const [k, v] of Object.entries(item.upload.fields)) body.set(k, v);
      body.set("file", new Blob([data], { type: "image/jpeg" }), "photo.jpg");
      const res = await fetch(item.upload.url, { method: "POST", body, redirect: "error" });
      assert.ok(res.ok, await res.text());
    };
    assert.equal((await api(owner, item.path + "/upload", "PUT", bytes, { "content-type": "image/jpeg" })).status, 409);
    await post(Buffer.alloc(bytes.length));
    assert.equal((await api(owner, item.path + "/complete", "POST")).status, 422);
    await post(bytes);
    const completed = await api(owner, item.path + "/complete", "POST");
    assert.equal(completed.status, 200, await completed.text());
    await post(Buffer.alloc(bytes.length));
    const verified = await api(owner, item.path + "/content");
    assert.deepEqual(Buffer.from(await verified.arrayBuffer()), bytes);
    assert.equal((await api(other, item.path + "/content")).status, 404);
    const head = await api(owner, item.path + "/content", "HEAD");
    assert.equal(head.status, 200);
    assert.equal(Number(head.headers.get("content-length")), bytes.length);
    const part = await api(owner, item.path + "/content", "GET", undefined, { range: "bytes=1-7" });
    assert.equal(part.status, 206);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), bytes.subarray(1, 8));
    const { rows } = await pool.query("SELECT object_id FROM winext.media_assets WHERE id=$1", [item.id]);
    const privateObject = item.upload.url + "/objects/" + rows[0].object_id;
    assert.ok([403, 404].includes((await fetch(privateObject)).status));
    await store.remove("objects/" + rows[0].object_id);
    assert.equal((await api(owner, item.path + "/content", "HEAD")).status, 503);
    assert.equal((await api(other, item.path + "/content", "HEAD")).status, 404);
    assert.equal((await api(owner, item.path, "DELETE")).status, 204);
    await assert.rejects(store.read("objects/" + rows[0].object_id, bytes.length), { message: "media_upload_missing" });
  }
);
