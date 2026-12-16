import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { preview } from "vite";
import { createPool } from "../../backend/src/db.ts";
import { sha256 } from "../../backend/src/identity.ts";
import { localMediaStore } from "../../backend/src/media-store.ts";
import { migrate } from "../../backend/src/migrate.ts";
import { createApi } from "../../backend/src/server.ts";
import { recordPaidPeriod } from "../../backend/src/membership.ts";
import { transaction } from "../../backend/src/transaction.ts";

const database = new URL(process.env.TEST_DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(database.hostname), "Use a dedicated local test database");
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const pool = createPool(database.href);
const work = await mkdtemp(join(tmpdir(), "winext-challenges-"));
const ffmpeg = process.env.WINEXT_FFMPEG || "ffmpeg";
const users = ["user", "user", "content_admin", "support_admin"].map(role => ({
  id: randomUUID(), role, token: randomBytes(32).toString("base64url"),
}));
const [owner, other, editor, support] = users;
const ids = users.map(user => user.id);
const fixed = randomUUID();
let api, site, browser;
try {
  await migrate(pool);
  for (const user of users) {
    await pool.query("INSERT INTO winext.users(id,role) VALUES($1,$2)", [user.id, user.role]);
    await pool.query("INSERT INTO winext.sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",
      [sha256(user.token), user.id]);
  }
  const movie = join(work,"movie.mp4"), logo = join(work,"logo.png");
  await promisify(execFile)(ffmpeg, ["-nostdin","-v","error","-f","lavfi","-i","color=c=blue:s=96x96:r=10",
    "-t","2","-c:v","libx264","-pix_fmt","yuv420p",movie,"-frames:v","1",logo], { timeout:30000, windowsHide:true });
  api = createApi(pool, undefined, {}, null, { store:localMediaStore(join(work,"objects")), ffmpeg }).listen(0,"127.0.0.1");
  await once(api,"listening");
  const origin = "http://127.0.0.1:" + api.address().port;
  async function request(user, path, data) {
    const response = await fetch(origin+path, {
      method:data ? "PUT" : "GET",
      headers:{ authorization:"Bearer "+user.token, "content-type":"application/json" },
      body:JSON.stringify(data),
    });
    assert.equal(response.status,200,path);
    return response.json();
  }
  await request(editor, "/admin/fixed-challenges/"+fixed, {
    title:"چالش ثابت مطالعه", category:"رشد ذهنی", calendar:["یک صفحه کتاب بخوان","سه جمله بنویس"],
  });
  site = await preview({ logLevel:"error", preview:{
    host:"127.0.0.1", port:0, proxy:{"/api/":{target:origin,rewrite:path=>path.slice(4)}},
  } });
  const base = "http://127.0.0.1:"+site.httpServer.address().port+"/?view=progress";
  browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:"chrome"});
  const context = await browser.newContext({viewport:{width:390,height:844},timezoneId:"Asia/Tehran",serviceWorkers:"block"});
  const login = async user => context.addCookies([{
    name:"__Secure-winext_session", value:user.token, domain:"127.0.0.1", path:"/", secure:true, httpOnly:true, sameSite:"Lax",
  }]);
  await login(owner);
  await context.addInitScript(()=>localStorage.setItem("winext:known-session","1"));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror",error=>errors.push(error.message));
  page.setDefaultTimeout(18000);
  const button = name => page.getByRole("button",{name,exact:true});
  const screenshot = async name => {
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
    const dir=process.env.WINEXT_TASK22_DIR ?? process.env.WINEXT_TASK21_DIR;
    if (dir) await page.screenshot({path:join(dir,name+".png")});
  };
  await page.goto(base);
  await page.getByText("چالش ثابت مطالعه",{exact:true}).click();
  await button("پیوستن به چالش").click();
  await page.getByText("یک صفحه کتاب بخوان").waitFor();
  await page.getByRole("link",{name:"روز ۲",exact:true}).click();
  await page.getByText("سه جمله بنویس").waitFor();
  await screenshot("fixed");
  await page.goto(base+"&screen=create");
  await button("ایجاد چالش خصوصی").click();
  await page.getByLabel("هدف من",{exact:true}).fill("مطالعه عصر");
  await page.getByLabel("قوانین و شرایط",{exact:true}).fill("بعد از کلاس");
  await button("رشد ذهنی").click();
  await page.getByLabel("تعداد روز",{exact:true}).fill("12");
  await page.getByLabel("لوگوی چالش (اختیاری)").setInputFiles(logo);
  await page.getByLabel("انتخاب فیلم یادگاری (حداکثر ۳ دقیقه)").setInputFiles(movie);
  const consent = page.getByRole("checkbox",{name:/برای بررسی به پشتیبانی/});
  await consent.waitFor();
  assert.equal(await consent.isChecked(),false);
  await consent.check();
  await screenshot("consent");
  await button("تأیید و ارسال به پشتیبانی").click();
  await page.getByText("ارسال‌شده به پشتیبانی",{exact:true}).waitFor();
  const personalUrl = page.url();
  await page.reload();
  await page.getByRole("heading",{name:"مطالعه عصر",exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector(".ph-day-head img")?.naturalWidth===96);
  await screenshot("personal");
  const mine = (await request(owner,"/me/personal-challenges")).items;
  assert.equal(mine.length,1);
  assert.equal(mine[0].days,12);
  assert.equal(mine[0].category,"رشد ذهنی");
  await page.goto(new URL("?view=activities",base).href);
  const cards = page.getByRole("navigation",{name:"چالش‌های من"});
  await cards.getByRole("link",{name:"مطالعه عصر",exact:true}).waitFor();
  await cards.getByRole("link",{name:"چالش ثابت مطالعه",exact:true}).click();
  await page.getByText("یک صفحه کتاب بخوان").waitFor();
  await page.goto(new URL("?view=personal",base).href);
  await page.getByRole("link",{name:"مطالعه عصر",exact:true}).click();
  await page.getByRole("heading",{name:"مطالعه عصر",exact:true}).waitFor();
  const queue = "/admin/personal-challenges";
  assert.ok((await request(support,queue)).items.some(c=>c.id===mine[0].id));
  await request(support,queue+"/"+mine[0].id+"/review",{revision:mine[0].revision});
  await page.goto(base);
  await page.getByText(/بررسی‌شده توسط پشتیبانی/).waitFor();
  await page.getByRole("link",{name:"ویرایش مطالعه عصر"}).click();
  await page.getByLabel("هدف من",{exact:true}).fill("مطالعه صبح");
  await button("ذخیرهٔ تغییرات").click();
  await page.getByRole("heading",{name:"مطالعه صبح",exact:true}).waitFor();
  await page.setViewportSize({width:1280,height:720});
  await screenshot("desktop");
  await login(other);
  await page.goto(personalUrl);
  await page.getByText("این چالش در دسترس نیست.").waitFor();
  assert.equal(await page.getByText("مطالعه صبح").count(),0);
  console.log("PASS fixed membership and calendar, private uploads, consent, support receipt, edit, reload and isolation");
  for (const user of [owner,other]) {
    await transaction(pool,db=>recordPaidPeriod(db,randomUUID(),user.id,{
      plan:"pro", startsAt:new Date(Date.now()-60000), endsAt:new Date(Date.now()+86400000),
    }));
  }
  const field = name=>page.getByLabel(name,{exact:true});
  const openPublic = async (user,title) => {
    await login(user);
    await page.goto(base);
    await page.locator(".ph-draft-row").filter({hasText:title}).first().getByRole("link").first().click();
  };
  await login(owner);
  await page.setViewportSize({width:390,height:844});
  await page.goto(base+"&screen=create");
  await page.getByRole("button",{name:/ایجاد چالش عمومی/}).click();
  await field("عنوان چالش").fill("ورزش عمومی");
  await field("تعداد روز").fill("1");
  await field("ساعت شروع").fill("00:00");
  await field("انتخاب ویدئوی معرفی (حداکثر ۲ دقیقه)").setInputFiles(movie);
  await page.locator(".ph-file-preview video").waitFor();
  await field("انتخاب لوگو").setInputFiles(logo);
  await page.locator(".ph-file-preview img").waitFor();
  await screenshot("public-form");
  await page.setViewportSize({width:1024,height:1535});
  await screenshot("public-reference");
  await page.getByRole("link",{name:"روز ۱",exact:true}).click();
  await field("نام جلسه").fill("جلسهٔ اول");
  await field("انتخاب ویدئوی جلسه (حداکثر ۱۵ دقیقه)").setInputFiles(movie);
  await page.locator(".ph-file-preview video").waitFor();
  await field("نام تمرین").fill("شنا");
  await button("افزودن تمرین").click();
  await page.getByText("شنا · ۱ عکس").waitFor();
  await screenshot("session-reference");
  await button("تأیید و ادامه").click();
  await page.reload();
  await page.locator(".ph-file-preview video").waitFor();
  await page.setViewportSize({width:360,height:800});
  await button("ارسال برای بررسی مدیر").click();
  await page.getByText(/در انتظار بررسی/).waitFor();
  const published = (await request(owner,"/public-challenges")).items.find(x=>x.title==="ورزش عمومی");
  assert.ok(published?.owner && published.status==="pending");
  assert.ok(!(await request(other,"/public-challenges")).items.some(x=>x.id===published.id));
  await openPublic(editor,"ورزش عمومی");
  await page.getByRole("dialog",{name:"بررسی چالش عمومی"}).waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll("dialog video")].filter(v=>v.readyState>=1).length===2);
  await screenshot("moderation");
  await field("توضیح برای مربی").fill("عنوان دقیق‌تر باشد");
  await button("درخواست اصلاح").click();
  await page.waitForURL(base);
  await openPublic(owner,"ورزش عمومی");
  await page.getByText("عنوان دقیق‌تر باشد").waitFor();
  await button("اصلاح و ارسال دوباره").click();
  await field("عنوان چالش").fill("شنای صبحگاهی");
  await page.getByText("پیش‌نویس روی این دستگاه ذخیره شد.").waitFor();
  await button("ارسال برای بررسی مدیر").click();
  await page.getByText(/در انتظار بررسی/).waitFor();
  await openPublic(editor,"شنای صبحگاهی");
  await button("تأیید و انتشار").click();
  await page.waitForURL(base);
  await openPublic(other,"شنای صبحگاهی");
  await button("بزن بریم").click();
  await page.getByText("شنا · ۱ عکس").waitFor();
  await page.waitForFunction(()=>document.querySelector(".ph-scenic video")?.readyState>=1);
  await screenshot("public-calendar");
  await page.reload();
  await page.getByText("شنا · ۱ عکس").waitFor();
  await openPublic(owner,"شنای صبحگاهی");
  await page.getByRole("heading",{name:"شنای صبحگاهی",exact:true}).waitFor();
  await page.locator(".coach-stats dd").getByText("۱",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log("PASS public draft, media upload, restricted review, correction, resubmission, publication, enrolment and coach count");
} finally {
  await browser?.close();
  if (site) await new Promise(resolve=>site.httpServer.close(resolve));
  if (api) await new Promise(resolve=>api.close(resolve));
  try {
    await pool.query("DELETE FROM winext.personal_challenges WHERE owner_id=ANY($1::uuid[])",[ids]);
    await pool.query(`DELETE FROM winext.public_challenges WHERE challenge_id IN
      (SELECT challenge_id FROM winext.public_challenge_reservations WHERE owner_id=ANY($1::uuid[]))`,[ids]);
    await pool.query("DELETE FROM winext.media_assets WHERE owner_id=ANY($1::uuid[])",[ids]);
    await pool.query("DELETE FROM winext.public_challenge_reservations WHERE owner_id=ANY($1::uuid[])",[ids]);
    await pool.query("DELETE FROM winext.fixed_challenge_members WHERE challenge_id=$1",[fixed]);
    await pool.query("DELETE FROM winext.fixed_challenges WHERE id=$1",[fixed]);
    await pool.query("DELETE FROM winext.users WHERE id=ANY($1::uuid[])",[ids]);
  } finally {
    await pool.end();
    await rm(work,{recursive:true,force:true});
  }
}
