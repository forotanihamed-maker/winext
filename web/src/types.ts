import type { MouseEvent } from "react";
import type { PreviewState, View } from "./lib/preview";

export type SheetName =
  | "menu"
  | "account"
  | "premium"
  | "levels"
  | "notifications"
  | "focus"
  | "personal"
  | "reports"
  | "domino"
  | "duel"
  | "create"
  | "history"
  | "timer"
  | "mind"
  | "run"
  | "disc-d"
  | "disc-i"
  | "disc-s"
  | "disc-c"
  | "people";

export type Ctx = {
  view: View;
  state: PreviewState;
  solo: ReturnType<typeof import("./lib/useSolo").useSolo>;
  save: <K extends keyof PreviewState>(key: K, value: PreviewState[K]) => void;
  go: (to: string) => void;
  link: (to: string) => {
    href: string;
    onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
  };
  openSheet: (name: SheetName) => void;
  closeSheet: () => void;
  announce: (message: string) => void;
};

export type ViewProps = { ctx: Ctx };
