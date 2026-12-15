export const duelMoves = { push_up: "شنا سوئدی", plank: "پلانک", squat: "اسکات" } as const;
export type DuelMove = keyof typeof duelMoves;
export const roomCode = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function getMove(s: string | null): DuelMove {
  return s && Object.hasOwn(duelMoves, s) ? (s as DuelMove) : "push_up";
}
export function duelOptions(params: URLSearchParams) {
  const n = Number(params.get("rounds")),
    t = params.get("time") ?? "";
  return {
    move: getMove(params.get("exercise")),
    rounds: [1, 2, 3].includes(n) ? n : 1,
    time: /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : "",
  };
}
export function duelQuery(params: URLSearchParams) {
  const out = new URLSearchParams(),
    room = params.get("room") ?? "";
  if (roomCode.test(room)) out.set("room", room);
  else if (params.get("new") === "1") {
    const { move, rounds, time } = duelOptions(params);
    out.set("new", "1");
    out.set("exercise", move);
    out.set("rounds", String(rounds));
    if (time) out.set("time", time);
  }
  if (params.get("from") === "progress") out.set("from", "progress");
  return out.size ? "&" + out.toString() : "";
}

export type DuelRoom = {
  id: string;
  exercise: DuelMove;
  hostName: string | null;
  guestName: string | null;
  roundCount: number;
  roundSeconds: number;
  scheduledAt: string | null;
  listed: boolean;
  status: "waiting" | "paired" | "finished" | "cancelled" | "expired";
  seat: "host" | "guest" | null;
};
export type DuelLobby = {mine: DuelRoom[]; open: DuelRoom[]; paired?: DuelRoom[]};
