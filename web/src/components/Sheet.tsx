import { useEffect, useRef } from "react";
import type { Ctx, SheetName } from "../types";
import { Icon } from "./Icon";
import { SHEET_TITLES } from "../lib/sheets";
import { ProfileMenuHeader } from "../profile/ProfileMenu";
import { SheetContent } from "./sheets/SheetContent";

export function Sheet({ name, ctx }: { name: SheetName | null; ctx: Ctx }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (name && !dialog.open) dialog.showModal();
    else if (!name && dialog.open) dialog.close();
  }, [name]);

  return (
    <dialog
      ref={dialogRef}
      className="sheet" data-panel={name ?? undefined}
      aria-labelledby="sheet-title"
      onClose={() => {
        if (name) ctx.closeSheet();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) ctx.closeSheet();
      }}
    >
      <div className="sheet-inner">
        {name === "menu" ? <><h2 className="sr-only" id="sheet-title">{SHEET_TITLES.menu}</h2><ProfileMenuHeader close={ctx.closeSheet}/></> : <header className="sheet-header">
          <h2 id="sheet-title">{name === "timer" && ctx.view === "mind" ? "تمرین رشد ذهنی" : name ? SHEET_TITLES[name] : ""}</h2>
          <form method="dialog">
            <button className="icon-button" type="submit" aria-label="بستن">
              <Icon name="close" />
            </button>
          </form>
        </header>}
        <div className="sheet-content">{name && <SheetContent name={name} ctx={ctx} />}</div>
      </div>
    </dialog>
  );
}
