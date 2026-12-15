import { useEffect, useRef, useState } from "react";
import { accountApi, RequestError } from "../account/api";
import { Icon } from "../components/Icon";
import "./duels.css";
import { RoomAudience, type Audience } from "./RoomAudience";
import { duelMoves as moves, duelOptions, duelQuery, roomCode as uuid, type DuelMove as Move, type DuelRoom as Room, type DuelLobby as Lobby } from "./links";

const art = import.meta.glob<string>("../../../mobile/assets/duels/*.webp", {eager:true,import:"default",query:"?url"});
const image = (name:string) => art["../../../mobile/assets/duels/"+name+".webp"];
const keys = Object.keys(moves) as Move[];
const fa = (n:number) => n.toLocaleString("fa-IR");
const fromProgress = new URLSearchParams(location.search).get("from")==="progress";
const lobbyUrl = "?view=duels"+(fromProgress?"&from=progress":"");
const roomUrl = (id:string) => lobbyUrl+"&room="+encodeURIComponent(id);
const statuses = {waiting:"در انتظار حریف",paired:"هر دو جایگاه تکمیل شد",expired:"مهلت پذیرش تمام شد",cancelled:"لغو شد",finished:"پایان‌یافته"};
const startTime = (r:Room) => r.scheduledAt ? new Date(r.scheduledAt).toLocaleString("fa-IR",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}) : "پس از پیوستن حریف";

export default function DuelView() {
  const params = new URLSearchParams(location.search);
  const roomId = params.get("room"), creating = !roomId && params.get("new")==="1";
  const [rooms,setRooms]=useState<Lobby>(), [room,setRoom]=useState<Room>();
  const [audience,setAudience]=useState<Audience>();
  const initial=duelOptions(params);
  const [filter,setFilter]=useState(""), [move,setMove]=useState<Move>(initial.move), [rounds,setRounds]=useState(initial.rounds);
  const [time,setTime]=useState(initial.time), [listed,setListed]=useState(true), [invite,setInvite]=useState("");
  const [error,setError]=useState(""), [busy,setBusy]=useState(false), [refresh,setRefresh]=useState(0);
  const [needsLogin,setNeedsLogin]=useState(false), [copied,setCopied]=useState(false);
  const pending=useRef<{signature:string;id:string;scheduledAt:string|null} | null>(null);
  const locked=useRef(false);
  function failed(e:unknown) {
    setNeedsLogin(e instanceof RequestError && e.status===401);
    setError(e instanceof Error ? e.message : "درخواست انجام نشد.");
  }
  useEffect(()=>{
    let active=true, timer=0;
    async function read() {
      try {
        if(roomId && !uuid.test(roomId)) throw Error("کد دعوت معتبر نیست.");
        if(creating) await accountApi("/me");
        else if(roomId) {
          let value:Room | undefined;
          try {value=await accountApi<Room>("/duels/"+roomId+"/preview");}
          catch(e){if(!(e instanceof RequestError) || e.status!==404)throw e;}
          if(!value || value.status==="paired" || value.status==="finished"){
            const summary=await accountApi<Audience>("/duels/"+roomId+"/audience");
            if(active) {setAudience(summary);setRoom(value);setError("");setNeedsLogin(false);}return;
          }
          if(active){setAudience(undefined);setRoom(value);}
        } else {
          const value=await accountApi<Lobby>("/duels"+(filter ? "?exercise="+filter : ""));
          if(active) setRooms(value);
        }
        if(active) {setError("");setNeedsLogin(false);}
      } catch(e) {if(active) failed(e);return;}
      if(active && !creating) timer=window.setTimeout(read,4000);
    }
    void read();
    return ()=>{active=false;clearTimeout(timer);};
  },[roomId,creating,filter,refresh]);
  async function act(task:()=>Promise<void>) {
    if(locked.current) return;
    locked.current=true;setBusy(true);setError("");
    try {await task();} catch(e){failed(e);} finally {locked.current=false;setBusy(false);}
  }
  async function create() {
    const signature=JSON.stringify([move,rounds,time,listed]);
    if(pending.current?.signature!==signature) {
      let scheduledAt:string|null=null;
      if(time) {const [h,m]=time.split(":").map(Number);const d=new Date();d.setHours(h,m,0,0);
        if(d.getTime()<=Date.now()) d.setDate(d.getDate()+1);scheduledAt=d.toISOString();}
      pending.current={signature,id:crypto.randomUUID(),scheduledAt};
    }
    const {id,scheduledAt}=pending.current;
    await accountApi("/duels/"+id,"PUT",{exercise:move,roundCount:rounds,roundSeconds:60,listed,scheduledAt});
    location.replace(roomUrl(id));
  }
  async function accept(id:string) {
    await accountApi("/duels/"+id+"/accept","POST");
    location.replace(roomUrl(id));
  }
  const card=(r:Room)=><article key={r.id} className="duel-card" style={{backgroundImage:'linear-gradient(90deg,#020b19 4%,#00101cbc 48%,transparent),url('+image(r.exercise==="push_up"?"push-card":r.exercise==="plank"?"plank-card":"squat")+')'}}>
    <a className="duel-card-hit" aria-label={moves[r.exercise]+"، "+statuses[r.status]} href={roomUrl(r.id)}><h2>{moves[r.exercise]}</h2><p>{r.hostName || "ورزشکار وینکست"} · {fa(r.roundCount)} راند</p>
    <p>زمان شروع · {startTime(r)}</p>{r.seat && <small>{statuses[r.status]}</small>}<span>{r.status==="paired"?"مشاهدهٔ رقابت": "آماده‌سازی دوئل"}</span></a></article>;
  return <main className={creating ? "duel-page duel-create" : "duel-page"} dir="rtl"><div className="duel-shell">
    <nav><a href={roomId||creating?lobbyUrl:fromProgress?"?view=progress&tab=duel":"./"}>بازگشت</a><b lang="en" dir="ltr">WIN<span>EXT</span>.app</b></nav>
    {error && <div role="alert">{error} {needsLogin?<a href={"?view=account&next=duels"+duelQuery(params)}>ورود به حساب</a>:<button onClick={()=>setRefresh(v=>v+1)}>تلاش دوباره</button>}</div>}
    {creating ? <form className="duel-form" onSubmit={e=>{e.preventDefault();void act(create);}}>
      <h1><Icon name="duel"/> دوئل</h1><p>با دوستت رقابت کن!</p><img className="duel-hero" src={image("arena")} alt=""/>
      <fieldset><legend>حرکت مورد نظر را انتخاب کن</legend><div className="duel-options">{keys.map(k=><button type="button" key={k} aria-pressed={move===k} onClick={()=>setMove(k)}><img src={image(k)} alt=""/>{moves[k]}</button>)}</div></fieldset>
      <fieldset><legend>تعداد راندها</legend><div className="duel-options">{[1,2,3].map(n=><button type="button" key={n} aria-pressed={rounds===n} onClick={()=>setRounds(n)}>{fa(n)}</button>)}</div></fieldset>
      <label>زمان برگزاری دوئل<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>
      <small>{time?"نزدیک‌ترین نوبت این ساعت به وقت دستگاه":"بدون ساعت مشخص · شروع پس از پیوستن حریف"} · هر راند ۶۰ ثانیه</small>
      <label className="duel-check"><input type="checkbox" checked={listed} onChange={e=>setListed(e.target.checked)}/> نمایش در فهرست حریفان</label>
      <button className="duel-primary" disabled={busy||needsLogin}><Icon name="bolt"/> ثبت دوئل</button>
    </form> : roomId && audience ? <RoomAudience key={roomId} id={roomId} initial={audience}/> : roomId ? <section className="duel-form"><h1>آماده‌سازی دوئل</h1>
      {room ? <><img className="duel-hero" src={image("arena")} alt=""/><h2>{moves[room.exercise]}</h2>
      <p>{fa(room.roundCount)} راند · هر راند {fa(room.roundSeconds)} ثانیه</p><p>{startTime(room)}</p><p role="status">{statuses[room.status]}</p>
      {room.status==="waiting" && <a className="duel-primary" href={"./practice.html?exercise="+(room.exercise==="push_up"?"pushup":room.exercise)}>تمرین با دوربین</a>}
      {!room.seat && room.status==="waiting" && <button className="duel-primary" disabled={busy} onClick={()=>void act(()=>accept(room.id))}>پذیرفتن</button>}
      {room.seat==="host" && room.status==="waiting" && <><label>کد دعوت<input readOnly dir="ltr" value={room.id} onFocus={e=>e.target.select()}/></label><button onClick={()=>void act(async()=>{await navigator.clipboard.writeText(location.href);setCopied(true);})}>{copied?"لینک کپی شد":"کپی لینک دعوت"}</button>
      <button disabled={busy} onClick={()=>void act(async()=>{await accountApi("/duels/"+room.id+"/cancel","POST");location.replace(lobbyUrl);})}>لغو دوئل</button></>}
      </> : !error && <p role="status">در حال دریافت دعوت…</p>}</section>
      : <><h1>دوئل‌ها</h1><form className="duel-search" onSubmit={e=>{e.preventDefault();const id=invite.trim();if(uuid.test(id)) location.assign(roomUrl(id));else setError("کد دعوت معتبر نیست.");}}>
      <input aria-label="کد دعوت" placeholder="جست‌وجو با کد دعوت" value={invite} onChange={e=>setInvite(e.target.value)}/><button><Icon name="search"/> جست‌وجو</button></form>
      <div className="duel-bar"><a className="duel-primary" href={lobbyUrl+"&new=1"}><Icon name="plus"/> ایجاد دوئل</a><select aria-label="فیلتر حرکت" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">همهٔ حرکت‌ها</option>{keys.map(k=><option key={k} value={k}>{moves[k]}</option>)}</select></div>
      {(rooms?.mine.length??0)>0 && <section><h2>اتاق‌های من</h2>{rooms?.mine.map(card)}</section>}
      {!!rooms?.paired?.length && <section><h2>دوئل‌های فعال</h2>{rooms.paired.map(card)}</section>}
      <section><h2>در انتظار حریف</h2>{rooms ? rooms.open.length?rooms.open.map(card):<p>دوئل بازی برای این انتخاب وجود ندارد.</p>:!error&&<p>در حال دریافت دوئل‌ها…</p>}</section></>}
    </div></main>;
}
