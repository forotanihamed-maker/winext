import { useEffect, useRef, useState } from "react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { Icon } from "../components/Icon";
import { saveFile, editEntry } from "./storage";
import { useLocalFile } from "./useLocalFile";
import { hubUrl, visit, backTo } from "./navigation";
import type { HubRoute } from "./navigation";
import type { Favorite } from "./model";

import { useHub } from "./context";

export function HubLink({
  to,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { to: Partial<HubRoute> }) {
  return (
    <a
      {...rest}
      href={hubUrl(to)}
      onClick={(e) => {
        if (e.button !== 0 || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        visit(to);
      }}
    >
      {children}
    </a>
  );
}
export function FavoriteButton({ item, title, icon="heart" }: { item: string; title: string; icon?:"heart"|"bell" }) {
  const { rows, run } = useHub(),
    key = "favorite:" + item,
    selected = rows.some((e) => e.key === key);
  return (
    <button
      type="button"
      className="ph-favorite"
      aria-label={"علاقه‌مندی " + title}
      aria-pressed={selected}
      onClick={() =>
        void run(() => editEntry<Favorite>(key, (prev) => (prev ? null : { key, type: "favorite", item })))
      }
    >
      <Icon name={icon} />
    </button>
  );
}
export function Panel({
  title,
  variant,
  children,
  wide = false,
  close,
  fallback,
}: {
  title: string;
  variant?: "public" | "session";
  children: ReactNode;
  wide?: boolean;
  close?: () => void;
  fallback?: Partial<HubRoute>;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    { route } = useHub();
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const trigger = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  const dismiss = close ?? (() => backTo(fallback ?? { tab: route.tab }));
  return (
    <dialog
      ref={dialog}
      className={"ph-dialog" + (wide ? " ph-wide" : "")}
      data-editor={variant}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <header className="ph-dialog-head">
        <button type="button" aria-label="بستن" onClick={dismiss}>
          <Icon name="close" />
        </button>
        <h2>{title}{variant && <Icon name={variant==="public" ? "people" : "calendar-check"}/>}</h2>
        {variant==="public" ? <span className="ph-editor-pro" dir="ltr"><Icon name="crown"/> PRO</span>
          : variant!=="session" && <Icon name="bolt" />}
      </header>
      {children}
    </dialog>
  );
}
export function SavedFile({
  id,
  limits,
  accept,
  label,
  accountFile,
  remoteId,
  onSaved,
  onBusy,
}: {
  id: string;
  limits?: number;
  remoteId?: string;
  onSaved?: () => Promise<void>;
  onBusy?: (value:boolean) => void;
  accept: "image" | "video";
  label: string;
  accountFile?: {
    savedId: string | null;
    selected?: File;
    choose: (file: File) => void;
    busy: (value: boolean) => void;
  };
}) {
  const { run, notice } = useHub(),
    { entry, url } = useLocalFile(id);
  const [busy, setBusy] = useState(false);
  const [preview,setPreview] = useState("");
  const selected = accountFile?.selected;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const saved = accountFile?.savedId ?? (!entry ? remoteId : undefined);
  const source = (accountFile ? preview : url) || (saved ? "/api/media/" + saved + "/content" : "");
  async function select(file: File | undefined) {
    if (!file || busy) return;
    if (!file.type.startsWith(accept + "/")) {
      notice("نوع فایل با این بخش سازگار نیست.");
      return;
    }
    setBusy(true);
    accountFile?.busy(true);
    onBusy?.(true);
    await run(async () => {
      if (limits && accept === "video") {
        const video = document.createElement("video"),
          src = URL.createObjectURL(file);
        try {
          const duration = await new Promise<number>((ok, no) => {
            const timeout = window.setTimeout(() => no(Error("خواندن مدت ویدئو ممکن نشد.")), 8000);
            video.preload = "metadata";
            video.onloadedmetadata = () => {
              clearTimeout(timeout);
              ok(video.duration);
            };
            video.onerror = () => {
              clearTimeout(timeout);
              no(Error("این ویدئو قابل خواندن نیست."));
            };
            video.src = src;
          });
          if (!Number.isFinite(duration) || duration <= 0 || duration > (accountFile ? limits : limits + 0.1))
            throw Error("مدت ویدئو از حد مجاز این بخش بیشتر است.");
        } finally {
          video.removeAttribute("src");
          video.load();
          URL.revokeObjectURL(src);
        }
      }
      if (accountFile) {
        accountFile.choose(file);
        setPreview(URL.createObjectURL(file));
      } else {
        await saveFile(id, file);
        await onSaved?.();
      }
    }, accountFile ? undefined : "فایل روی این دستگاه ذخیره شد.");
    setBusy(false);
    accountFile?.busy(false);
    onBusy?.(false);
  }
  return (
    <div className="ph-upload">
      <label className="ph-pick">
        <Icon name={accept === "image" ? "picture" : "camera"} />
        <span>{label}</span>
        <input
          type="file"
          accept={accept + "/*"}
          aria-label={label}
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.currentTarget.value = "";
            void select(file);
          }}
        />
      </label>
      {(source || (!accountFile && entry)) && (
        <div className="ph-file-preview">
          {source &&
            (accept === "image" ? (
              <img src={source} alt={label} />
            ) : (
              <video src={source} controls playsInline preload="none" />
            ))}
          <small dir="auto">{selected?.name ?? entry?.name ?? "ذخیره‌شده در حساب"}</small>
        </div>
      )}
    </div>
  );
}
