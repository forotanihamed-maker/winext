import { transaction } from "./transaction.ts";
import type { Pool, PoolClient } from "pg";

export type Exercise = "push_up" | "squat" | "plank";
type Seat = "host" | "guest";
export type Rules = { exercise: Exercise; roundCount: number; roundSeconds: number };
export type LobbyRules = Rules & { listed?: boolean; scheduledAt?: string | null };
export type Round = { host: number; guest: number };
export type Finish = { rounds: Round[]; disconnected?: Seat };
type Duel = Rules & { listed: boolean; scheduledAt: Date | null; cancelled: boolean; id: string; hostId: string; guestId: string | null;
  hostTier: number | null; guestTier: number | null };
type Result = { winner: Seat | null; reason: "rounds" | "disconnect"; rewardPoints: number | null };

export class DuelError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}

const duelColumns = `id, exercise, listed, scheduled_at AS "scheduledAt", cancelled, round_count AS "roundCount", round_seconds AS "roundSeconds",
  host_id AS "hostId", guest_id AS "guestId", host_tier AS "hostTier", guest_tier AS "guestTier"`;
const resultColumns = 'winner, reason, reward_points AS "rewardPoints"';

function bounded(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max;
}

async function lockDuel(db: PoolClient, id: string) {
  const { rows } = await db.query<Duel>(`SELECT ${duelColumns} FROM winext.duels WHERE id=$1 FOR UPDATE`, [id]);
  if (!rows[0]) throw new DuelError("duel_not_found");
  return rows[0];
}

export async function createDuel(pool: Pool, id: string, actor: string, rules: LobbyRules) {
  const scheduledAt = rules.scheduledAt ?? null;
  if ((rules.listed !== undefined && typeof rules.listed !== "boolean") ||
      (scheduledAt !== null && (typeof scheduledAt !== "string" ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(scheduledAt) ||
        !Number.isFinite(Date.parse(scheduledAt)) || new Date(scheduledAt).toISOString() !== scheduledAt))) {
    throw new DuelError("invalid_rules");
  }
  if (!["push_up", "squat", "plank"].includes(rules.exercise) ||
      !bounded(rules.roundCount, 1, 100) || !bounded(rules.roundSeconds, 1, 86400)) {
    throw new DuelError("invalid_rules");
  }
  return transaction(pool, async db => {
    const { rows } = await db.query("SELECT competition_tier FROM winext.users WHERE id=$1", [actor]);
    if (!rows.length) throw new DuelError("unknown_actor");
    const insert = await db.query(`INSERT INTO winext.duels (id, host_id, host_tier, exercise, round_count, round_seconds, listed, scheduled_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
      [id, actor, rows[0].competition_tier, rules.exercise, rules.roundCount, rules.roundSeconds, rules.listed ?? false, scheduledAt]);
    if (insert.rowCount && scheduledAt && Date.parse(scheduledAt) <= Date.now()) throw new DuelError("time_passed");
    const duel = await lockDuel(db, id);
    if (duel.hostId !== actor || duel.listed !== (rules.listed ?? false) || (duel.scheduledAt?.toISOString() ?? null) !== scheduledAt || duel.exercise !== rules.exercise ||
        duel.roundCount !== rules.roundCount || duel.roundSeconds !== rules.roundSeconds) {
      throw new DuelError("duel_id_conflict");
    }
    return duel;
  });
}

export async function acceptDuel(pool: Pool, id: string, actor: string) {
  return transaction(pool, async db => {
    const duel = await lockDuel(db, id);
    if (duel.hostId === actor) throw new DuelError("self_accept");
    if (duel.guestId === actor) return duel;
    if (duel.cancelled || (duel.scheduledAt && duel.scheduledAt.getTime() <= Date.now())) throw new DuelError("room_closed");
    if (duel.guestId) throw new DuelError("duel_full");
    const { rows } = await db.query<Duel>(`UPDATE winext.duels d SET guest_id=u.id, guest_tier=u.competition_tier
      FROM winext.users u WHERE d.id=$1 AND u.id=$2 RETURNING d.id, d.exercise,
      d.round_count AS "roundCount", d.round_seconds AS "roundSeconds", d.host_id AS "hostId",
      d.guest_id AS "guestId", d.host_tier AS "hostTier", d.guest_tier AS "guestTier"`, [id, actor]);
    if (!rows.length) throw new DuelError("unknown_actor");
    return rows[0];
  });
}

export async function cancelWaiting(pool: Pool, id: string, actor: string) {
  return transaction(pool, async db => {
    const duel = await lockDuel(db,id);
    if (duel.hostId !== actor) throw new DuelError("duel_not_found");
    if (duel.guestId) throw new DuelError("duel_full");
    await db.query("UPDATE winext.duels SET cancelled=true WHERE id=$1", [id]);
  });
}

export function decideWinner(rules: Rules, finish: Finish): Seat | null {
  const { rounds, disconnected } = finish;
  if (!Array.isArray(rounds) || rounds.length > rules.roundCount ||
      (disconnected === undefined && rounds.length !== rules.roundCount) ||
      (disconnected !== undefined && disconnected !== "host" && disconnected !== "guest")) {
    throw new DuelError("invalid_rounds");
  }
  const ceiling = rules.exercise === "plank" ? rules.roundSeconds : 2147483647;
  let roundLead = 0;
  let scoreLead = 0;
  for (const round of rounds) {
    if (!round || !bounded(round.host, 0, ceiling) || !bounded(round.guest, 0, ceiling)) {
      throw new DuelError("invalid_performance");
    }
    roundLead += Math.sign(round.host - round.guest);
    scoreLead += round.host - round.guest;
  }
  if (disconnected) return disconnected === "host" ? "guest" : "host";
  const lead = roundLead || scoreLead;
  return lead === 0 ? null : lead > 0 ? "host" : "guest";
}

export async function finalizeDuel(pool: Pool, id: string, finish: Finish) {
  return transaction(pool, async db => {
    const duel = await lockDuel(db, id);
    if (!duel.guestId) throw new DuelError("missing_opponent");
    const winner = decideWinner(duel, finish);
    const reason = finish.disconnected ? "disconnect" : "rounds";
    const existing = await db.query<Result>(`SELECT ${resultColumns} FROM winext.duel_results WHERE duel_id=$1`, [id]);
    const result = existing.rows[0];
    if (result) {
      const { rows } = await db.query<Round>(`SELECT host_score AS host, guest_score AS guest
        FROM winext.duel_rounds WHERE duel_id=$1 ORDER BY round_number`, [id]);
      if (result.winner !== winner || result.reason !== reason || rows.length !== finish.rounds.length ||
          rows.some((r,i) => r.host !== finish.rounds[i].host || r.guest !== finish.rounds[i].guest)) {
        throw new DuelError("result_conflict");
      }
      return result;
    }
    await db.query(`INSERT INTO winext.duel_rounds (duel_id, round_number, host_score, guest_score)
      SELECT $1, n, host, guest FROM unnest($2::integer[], $3::integer[]) WITH ORDINALITY AS r(host,guest,n)`,
      [id, finish.rounds.map(r => r.host), finish.rounds.map(r => r.guest)]);
    const opponentTier = winner === "host" ? duel.guestTier : duel.hostTier;
    const points = {1: 100, 13: 50, 50: 30} as Record<number, number>;
    const reward = winner === null ? 0 : opponentTier === null ? null : points[opponentTier];
    const { rows } = await db.query<Result>(`INSERT INTO winext.duel_results (duel_id, reason, winner, reward_points)
      VALUES ($1,$2,$3,$4) RETURNING ${resultColumns}`, [id, reason, winner, reward]);
    return rows[0];
  });
}
