import type { CSSProperties } from "react";
import symbolSheet from "../../public/assets/icons.svg?raw";

// External SVG <use> requests can bypass the service worker when an installed PWA is offline.
const localSymbols = { __html: symbolSheet.replaceAll('id="', 'id="winext-icon-') };
export function IconSymbols() {
  return <div aria-hidden="true" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden", pointerEvents: "none" }}
    dangerouslySetInnerHTML={localSymbols} />;
}

export type IconName =
  | "document"
  | "user-plus"
  | "cap"
  | "lock"
  | "camera"
  | "picture"
  | "sun"
  | "moon"
  | "star"
  | "trophy"
  | "bolt"
  | "mail"
  | "phone"
  | "shield"
  | "link"
  | "copy"
  | "qr"
  | "download"
  | "send"
  | "chat"
  | "share"
  | "info"
  | "menu"
  | "heart"
  | "rank"
  | "left"
  | "right"
  | "double-right"
  | "sprint"
  | "lotus-outline"
  | "calendar-check"
  | "list"
  | "growth"
  | "lotus"
  | "lotus-bloom"
  | "run"
  | "user"
  | "bell"
  | "target"
  | "flame"
  | "clock"
  | "calculator"
  | "bank-card"
  | "exchange"
  | "headphones"
  | "play"
  | "pause"
  | "check"
  | "crown"
  | "close"
  | "learn"
  | "people"
  | "search"
  | "bag"
  | "duel"
  | "pin"
  | "weights"
  | "bed"
  | "flask"
  | "pencil"
  | "plus";

type IconProps = {
  name: IconName;
  className?: string;
  style?: CSSProperties;
};

export function Icon({ name, className, style }: IconProps) {
  return (
    <svg aria-hidden="true" className={className} style={style}>
      <use href={`#winext-icon-${name}`} />
    </svg>
  );
}
