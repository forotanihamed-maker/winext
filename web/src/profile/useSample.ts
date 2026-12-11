import { useMemo, useSyncExternalStore } from "react";
import { parseSample, readSample, subscribeSample } from "./sample";

export function useSample() {
  const raw = useSyncExternalStore(subscribeSample, readSample);
  return useMemo(() => parseSample(raw), [raw]);
}
