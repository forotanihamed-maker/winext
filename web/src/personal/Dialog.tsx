import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Icon } from "../components/Icon";

export function Dialog({label,close,children}:{label:string;close:()=>void;children:ReactNode}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={dialog} className="planner-dialog" aria-label={label} onCancel={e=>{e.preventDefault();close()}}>
    <button className="icon-button square-button dialog-close" aria-label="بستن پنجره" onClick={close}><Icon name="close"/></button>
    {children}
  </dialog>;
}
