import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { accountApi } from "../account/api";

type Clock = {round:number; hostReady:boolean; guestReady:boolean; readyOpensAt:number;
  startsAt:number|null; endsAt:number|null; serverNow:number};
type Sample = {state:Clock; anchor:number};
const fa = (n:number) => n.toLocaleString("fa-IR");

export function RoundClock({id,seat}:{id:string;seat:"host"|"guest"}) {
  const [sample,setSample]=useState<Sample|null>(null);
  const [now,setNow]=useState(performance.now());
  const [error,setError]=useState(false);
  const ready=useRef<(() => void) | null>(null);
  useEffect(()=>{
    let active=true, requested:number|undefined, lastResponse=0, seq=0, applied=0;
    let current:Clock|undefined, pending=0;
    const socket=io({path:"/api/duel-events",auth:{duelId:id},extraHeaders:{"X-Winext-Client":"web"},
      transports:["polling","websocket"],forceNew:true,autoConnect:false});
    async function sync(round?:number) {
      const serial=++seq, sent=performance.now();
      pending++;
      try {
        let state:Clock;
        if(socket.connected) {
          const reply=await (round===undefined ? socket.timeout(2200).emitWithAck("round:sync")
            : socket.timeout(2200).emitWithAck("round:ready",round));
          if(!reply?.state) throw Error();
          state=reply.state;
        } else {
          state=await accountApi<Clock>("/duels/"+id+"/clock"+(round===undefined?"":"/"+round+"/ready"),round===undefined?"GET":"POST");
        }
        const received=performance.now();
        if(!active || (current && (state.serverNow<current.serverNow ||
          (state.serverNow===current.serverNow && serial<applied)))) return;
        applied=serial;current=state;lastResponse=received;
        if(state.startsAt!==null || requested!==state.round) requested=undefined;
        setSample({state,anchor:(sent+received)/2});setNow(received);setError(false);
      } catch {
        if(active && serial>=applied) setError(true);
      } finally { pending--; }
    }
    function reconcile() {
      if(document.hidden) {requested=undefined;return;}
      if(performance.now()-lastResponse>14000) requested=undefined;
      void sync(requested);
    }
    function onChange(){void sync();}
    ready.current=()=>{if(current){requested=current.round;void sync(requested);}};
    socket.on("connect",onChange).on("round:changed",onChange);
    socket.connect();void sync();
    const poll=window.setInterval(()=>{
      if(!pending && (!socket.connected || performance.now()-lastResponse>=4500)) reconcile();
    },1500);
    const tick=window.setInterval(()=>setNow(performance.now()),100);
    document.addEventListener("visibilitychange",reconcile);
    return ()=>{active=false;ready.current=null;socket.disconnect();clearInterval(poll);clearInterval(tick);
      document.removeEventListener("visibilitychange",reconcile);};
  },[id]);
  const s=sample?.state;
  const time=s && sample ? s.serverNow+now-sample.anchor : 0;
  const remaining=(deadline:number)=>fa(Math.max(0,Math.ceil((deadline-time)/1000)));
  const mine=seat==="host"?s?.hostReady:s?.guestReady;
  return <section aria-label="ساعت راند">
    {s && <><h2>راند {fa(s.round)}</h2>
      {s.startsAt===null ? <>
        <p>{s.hostReady?"میزبان آماده است":"در انتظار میزبان"} · {s.guestReady?"حریف آماده است":"در انتظار حریف"}</p>
        <button className="duel-primary" disabled={mine || time<s.readyOpensAt} onClick={()=>ready.current?.()}>
          {time<s.readyOpensAt?"آمادگی تا "+remaining(s.readyOpensAt)+" ثانیهٔ دیگر":mine?"آمادگی شما ثبت شد":"من آماده‌ام"}</button></>
        : time<s.startsAt ? <p>شروع راند تا {remaining(s.startsAt)} ثانیه</p>
        : s.endsAt!==null && time<s.endsAt ? <p>راند در جریان است · {remaining(s.endsAt)} ثانیه مانده</p>
        : <p>زمان راند تمام شد</p>}</>}
    {error ? <p role="status">در حال برقراری دوبارهٔ ارتباط با ساعت راند…</p>
      : !s && <p>در حال دریافت ساعت راند…</p>}
  </section>;
}
