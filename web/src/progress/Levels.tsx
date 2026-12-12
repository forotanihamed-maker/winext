import { useEffect, useRef, useState } from "react";
import { hasAccountSession } from "../account/api";
import { AppHeader } from "../components/AppHeader";
import type { Ctx } from "../types";

const domains = ["نظم شخصی", "آرامش درونی", "رشد ذهنی", "ورزش"];
const levels = [
  { percent: 1, name: "لجند", english: "LEGENDS ONLY", target: 3000 },
  { percent: 13, name: "حرفه‌ای", english: "PROFESSIONAL", target: 1500 },
  { percent: 50, name: "پیشرفته", english: "ADVANCED", target: 750 },
  { percent: 70, name: "آماده تغییر", english: "READY FOR CHANGE", target: 250 },
];

export function Levels({ctx, close}: {ctx:Ctx; close:()=>void}) {
  const [closing,setClosing] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const board = useRef<HTMLElement>(null);
  // Per-domain balances for signed-in accounts still await the scoring service.
  const balance = hasAccountSession() ? "—" : "0";

  useEffect(()=>{
    closeButton.current?.focus({preventScroll:true});
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        setClosing(true);
      }
    };
    window.addEventListener("keydown",escape);
    return ()=>window.removeEventListener("keydown",escape);
  },[]);

  useEffect(()=>{
    if (!closing) return;
    if (!board.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      close();
      return;
    }
    const slide = board.current.animate(
      [{transform:"translateY(0)"},{transform:"translateY(100dvh)"}],
      {duration:220,easing:"ease-in",fill:"forwards"}
    );
    void slide.finished.then(close,()=>{});
    return ()=>slide.cancel();
  },[closing,close]);

  return <>
    <AppHeader ctx={ctx} onBack={()=>setClosing(true)} closingLevels={closing} rankRef={closeButton}/>
    <section className="level-board" id="level-board" ref={board} aria-label="سطح‌ها">
      {levels.map(({percent,name,english,target})=><article className="level-card" key={percent}>
        {domains.map((domain,i)=><div key={domain} className={"level-domain area-" + i}>
          <b>{domain}</b><span dir="ltr"><em>{balance}</em> / {target}</span><small>برای رسیدن به سطح بعدی</small>
        </div>)}
        <h2 className="level-percent" dir="ltr">{percent}<small>%</small></h2>
        <div className="level-caption"><b>سطح {name}</b><span lang="en">{english}</span></div>
      </article>)}
    </section>
  </>;
}
