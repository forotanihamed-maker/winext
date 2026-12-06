import type { CSSProperties } from "react";
import { asset } from "../lib/preview";

export type IconName =
  | "menu"
  | "heart"
  | "rank"
  | "left"
  | "right"
  | "double-right"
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
  | "headphones"
  | "play"
  | "pause"
  | "check"
  | "crown"
  | "close"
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
      <use href={`${asset("icons.svg")}#${name}`} />
    </svg>
  );
}
