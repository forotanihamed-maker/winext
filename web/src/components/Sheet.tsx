import { useEffect, useRef } from "react";
import type { Ctx, SheetName } from "../types";
import { Icon } from "./Icon";
import { SHEET_TITLES } from "../lib/sheets";
import { SheetContent } from "./sheets/SheetContent";

export function Sheet({ name, ctx }: { name: Exclude<SheetName, "menu"> | null; ctx: Ctx }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const updateTop = () => {
      const header = document.querySelector(".primary-header");
      if (header) dialog.style.setProperty("--inbox-top", Math.round(header.getBoundingClientRect().bottom + 4) + "px");
    };
    if (name === "notifications") {
      updateTop();
      window.addEventListener("resize", updateTop);
    }
    if (name && !dialog.open) dialog.showModal();
    else if (!name && dialog.open) dialog.close();
    return () => window.removeEventListener("resize", updateTop);
  }, [name]);

  return (
    <dialog
      ref={dialogRef}
      className="sheet" data-panel={name ?? undefined}
      aria-label={name === "notifications" ? "صندوق پیام‌ها" : undefined}
      aria-labelledby={name === "notifications" ? undefined : "sheet-title"}
      onClose={() => {
        if (name) ctx.closeSheet();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) ctx.closeSheet();
      }}
    >
      <div className="sheet-inner">
        <header className="sheet-header">
          <h2 id="sheet-title">{name === "timer" && ctx.view === "mind" ? "تمرین رشد ذهنی" : name === "notifications" ? "برو سراغ برد بعدی" : name ? SHEET_TITLES[name] : ""}</h2>
          <form method="dialog">
            <button className="icon-button" type="submit" aria-label={name === "notifications" ? "بازگشت" : "بستن"}>
              <Icon name={name === "notifications" ? "left" : "close"} />
            </button>
          </form>
        </header>
        <div className="sheet-content">{name && <SheetContent name={name} ctx={ctx} />}</div>
      </div>
    </dialog>
  );
}
