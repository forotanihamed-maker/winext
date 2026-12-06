import type { Pool } from "pg";
import { DuelError } from "./duels.ts";
import { transaction } from "./transaction.ts";

export const duelIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
type ClockRow = { round_number: number; host_ready: boolean; guest_ready: boolean;
  ready_until: Date | null; revision:number; starts_at: Date | null; ends_at: Date | null };
type Room = { host_id: string; guest_id: string | null; round_count: number;
  round_seconds: number; scheduled_at: Date | null; cancelled: boolean };
const fields = "round_number,host_ready,guest_ready,starts_at,ends_at,ready_until,revision";

export async function roundClock(pool: Pool, id: string, actor: string, readyRound?: number) {
  if (!duelIdPattern.test(id)) throw new DuelError("invalid_id");
  return transaction(pool, async db => {
    // All readiness writes and duel finalization serialize on the same parent row.
    const {rows:[room]} = await db.query<Room>(`SELECT host_id,guest_id,round_count,
      round_seconds,scheduled_at,cancelled FROM winext.duels
      WHERE id=$1 AND $2 IN (host_id,guest_id)` + (readyRound === undefined ? " FOR SHARE" : " FOR UPDATE"), [id,actor]);
    if (!room) throw new DuelError("duel_not_found");
    if (!room.guest_id || room.cancelled || (await db.query("SELECT 1 FROM winext.duel_results WHERE duel_id=$1",[id])).rowCount)
      throw new DuelError("room_closed");
    if (readyRound !== undefined && (!Number.isInteger(readyRound) || readyRound < 1 || readyRound > room.round_count))
      throw new DuelError("invalid_round");
    const {rows:[latest]} = await db.query<ClockRow>(`SELECT ${fields} FROM winext.duel_clock
      WHERE duel_id=$1 ORDER BY round_number DESC LIMIT 1`, [id]);
    const {rows:[clock]} = await db.query<{now:Date}>("SELECT clock_timestamp() AS now");
    const now = clock.now.getTime();
    let row = latest;
    if (!row || (row.ends_at && row.ends_at.getTime() <= now && row.round_number < room.round_count))
      row = {round_number: (row?.round_number ?? 0) + 1, host_ready:false, guest_ready:false, starts_at:null, ends_at:null, ready_until:null, revision:0};
    if (readyRound !== undefined && readyRound > row.round_number) throw new DuelError("round_out_of_order");
    const readyOpensAt = row.round_number === 1 && room.scheduled_at ? room.scheduled_at.getTime() - 15000 : 0;
    if (!row.starts_at && row.ready_until && row.ready_until.getTime() <= now) {
      row.host_ready = false; row.guest_ready = false;
    }
    const seat = actor === room.host_id ? "host_ready" : "guest_ready";
    if (readyRound === row.round_number && now < readyOpensAt) throw new DuelError("round_not_open");
    const renew = row.ready_until && row.ready_until.getTime() - now < 9000;
    const changed = readyRound === row.round_number && !row.starts_at && (!row[seat] || !!renew);
    if (changed) {
      row[seat] = true;
      row.revision++;
      row.ready_until = new Date(now+15000);
      if (row.host_ready && row.guest_ready) {
        const start = Math.max(now + 3000, room.scheduled_at?.getTime() ?? 0);
        row.ready_until = null;
        row.starts_at = new Date(start);
        row.ends_at = new Date(start + room.round_seconds * 1000);
      }
      await db.query(`INSERT INTO winext.duel_clock (duel_id,${fields})
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (duel_id,round_number) DO UPDATE
        SET host_ready=EXCLUDED.host_ready, guest_ready=EXCLUDED.guest_ready,
        starts_at=EXCLUDED.starts_at, ends_at=EXCLUDED.ends_at, ready_until=EXCLUDED.ready_until, revision=EXCLUDED.revision`,[id,row.round_number,
        row.host_ready,row.guest_ready,row.starts_at,row.ends_at,row.ready_until,row.revision]);
    }
    return {changed, state:{duelId:id,readyOpensAt,revision:row.revision,round:row.round_number,hostReady:row.host_ready,guestReady:row.guest_ready,
      startsAt:row.starts_at?.getTime() ?? null,endsAt:row.ends_at?.getTime() ?? null, serverNow:now}};
  });
}
