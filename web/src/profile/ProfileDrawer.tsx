import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { SHEET_TITLES } from "../lib/sheets";
import { closeProfileMenu, profileMenuIsOpen, subscribeProfile } from "./navigation";
import { ProfileMenu, ProfileMenuHeader } from "./ProfileMenu";

export function ProfileDrawer() {
  const open = useSyncExternalStore(subscribeProfile, profileMenuIsOpen);
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return <dialog ref={ref} className="sheet" data-panel="menu" dir="rtl" aria-label={SHEET_TITLES.menu}
    onCancel={event => { event.preventDefault(); closeProfileMenu(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX > bounds.right || event.clientX < bounds.left) closeProfileMenu();
    }}>
    <div className="sheet-inner">
      <ProfileMenuHeader close={closeProfileMenu}/>
      <div className="sheet-content"><ProfileMenu/></div>
    </div>
  </dialog>;
}
