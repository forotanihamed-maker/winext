import { createContext, useContext } from "react";
import type { HubRoute } from "./navigation";
import type { Entry } from "./model";

type HubContext = {
  route: HubRoute;
  rows: Entry[];
  ready: boolean;
  viewerId?: string;
  notice: (message: string) => void;
  run: (job: () => Promise<void>, success?: string) => Promise<boolean>;
};
export const Hub = createContext<HubContext | null>(null);
export function useHub() {
  const value = useContext(Hub);
  if (!value) throw Error("Progress context missing");
  return value;
}
