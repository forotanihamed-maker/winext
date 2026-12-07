// First seven speed stages of Yo-Yo IR1, as shown by WINEXT's seven-stage reference.
const speeds = [10, 12, 13, 13.5, 14, 14.5, 15];
const bouts = [1, 1, 2, 3, 4, 8, 8];
export const STAGES = speeds.length;
export const RECOVERY_MS = 10000;
export const LEASE_MS = 12000;
type Shuttle = { stage: number; speed: number; start: number; turn: number; back: number; end: number };
export const shuttles: Shuttle[] = [];
let offset = 0;
for (const [stage, speed] of speeds.entries()) {
  const leg = 72000 / speed; // 20 metres at kilometres per hour, in milliseconds.
  for (let n = 0; n < bouts[stage]; n++) {
    shuttles.push({ stage: stage + 1, speed, start: Math.round(offset), turn: Math.round(offset + leg),
      back: Math.round(offset + 2 * leg), end: Math.round(offset + 2 * leg + RECOVERY_MS) });
    offset += 2 * leg + RECOVERY_MS;
  }
}
export type Attempt = {
  id: string; owner: string; startedAt: number; seenAt: number; index: number;
  completed: number; misses: number; confirmed: boolean;
};
export type EndReason = "stopped" | "missed" | "complete" | "interrupted";
export type Result = { id: string; finishedAt: number; durationMs: number; completed: number; stage: number; reason: EndReason };
export type Event =
  | { kind: "start"; id: string; owner: string }
  | { kind: "refresh" }
  | { kind: "pulse" | "stop" | "interrupt"; id: string; owner: string }
  | { kind: "confirm"; id: string; owner: string; index: number };
type Transition = { active: Attempt | null; result?: Result };

export function phaseAt(attempt: Attempt, now: number) {
  const shuttle = shuttles[attempt.index];
  const elapsed = Math.max(0, now - attempt.startedAt);
  if (elapsed < shuttle.turn) return { phase: "out", remaining: shuttle.turn - elapsed } as const;
  if (elapsed < shuttle.back) return { phase: "back", remaining: shuttle.back - elapsed } as const;
  return { phase: "recover", remaining: Math.max(0, shuttle.end - elapsed) } as const;
}

function end(attempt: Attempt, at: number, reason: EndReason): Transition {
  return { active: null, result: { id: attempt.id, finishedAt: at, durationMs: Math.max(0, at - attempt.startedAt),
    completed: attempt.completed, stage: shuttles[attempt.index].stage, reason } };
}

export function advance(active: Attempt | null, event: Event, now: number): Transition {
  if (!active) {
    if (event.kind !== "start") return { active: null };
    return { active: { id: event.id, owner: event.owner, startedAt: now, seenAt: now, index: 0,
      completed: 0, misses: 0, confirmed: false } };
  }
  if (now - active.seenAt >= LEASE_MS) return end(active, active.seenAt, "interrupted");
  if (event.kind === "refresh" || event.kind === "start" || event.owner !== active.owner || event.id !== active.id) return { active };
  const at = Math.max(now, active.seenAt);
  if (event.kind === "interrupt") return end(active, at, "interrupted");
  let next = { ...active, seenAt: at };
  const elapsed = at - next.startedAt;
  // Resolve deadlines before handling user input; delayed or retried confirmations cannot move to another bout.
  while (elapsed >= shuttles[next.index].end) {
    const boundary = next.startedAt + shuttles[next.index].end;
    if (!next.confirmed) next.misses++;
    if (next.misses >= 2) return end(next, boundary, "missed");
    if (next.index + 1 === shuttles.length) return end(next, boundary, "complete");
    next = { ...next, index: next.index + 1, confirmed: false };
  }
  if (event.kind === "stop") return end(next, at, "stopped");
  if (event.kind === "confirm" && event.index === next.index && !next.confirmed && elapsed >= shuttles[next.index].back) {
    next.confirmed = true;
    next.completed++;
    if (next.index + 1 === shuttles.length) return end(next, at, "complete");
  }
  return { active: next };
}

export function mmss(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds / 60).toString().padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}
