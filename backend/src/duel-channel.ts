import type { Server as HttpServer } from "node:http";
import type { Pool } from "pg";
import { Server } from "socket.io";
import { createClient } from "redis";
import { duelIdPattern, roundClock } from "./duel-clock.ts";
import { DuelError } from "./duels.ts";
import type { Authenticate } from "./duel-http.ts";

type Clock = Awaited<ReturnType<typeof roundClock>>["state"];
const topic = "winext:duels:clock:v1";

// A delayed publisher must never replace a newer snapshot after a concurrent commit.
const publish = `
local previous = redis.call('GET', KEYS[1])
if previous then
  local p = cjson.decode(previous)
  local n = cjson.decode(ARGV[1])
  if p.round > n.round or (p.round == n.round and p.revision >= n.revision) then return 0 end
end
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
redis.call('PUBLISH', ARGV[3], ARGV[4])
return 1`;

export function attachDuelChannel(server: HttpServer, pool: Pool, authenticate: Authenticate) {
  const io = new Server(server,{path:"/duel-events",serveClient:false,maxHttpBufferSize:4096});
  const redisUrl = process.env.REDIS_URL;
  const publisher = redisUrl ? createClient({url:redisUrl, disableOfflineQueue:true,
    socket:{connectTimeout:2500}}) : null;
  const subscriber = publisher?.duplicate();
  function notify(id:string) { io.to(id).emit("round:changed"); }
  if (publisher && subscriber) {
    for (const client of [publisher,subscriber]) {
      let reported = false;
      client.on("ready", () => { reported = false; });
      client.on("error", () => {
        if (!reported) console.warn("Redis round channel disconnected; clients will resync from PostgreSQL");
        reported = true;
      });
    }
    void publisher.connect().catch(() => {});
    void subscriber.connect().then(() => subscriber.subscribe(topic, id => {
      if (duelIdPattern.test(id)) notify(id);
    })).catch(() => {});
    server.once("close", () => {
      if (publisher.isOpen) publisher.destroy();
      if (subscriber.isOpen) subscriber.destroy();
    });
  }
  function changed(state:Clock) {
    notify(state.duelId);
    if (!publisher?.isReady) return;
    const ttl = state.startsAt === null ? 15 : Math.max(3600,Math.ceil(((state.endsAt ?? state.serverNow)-state.serverNow)/1000)+3600);
    void publisher.eval(publish,{keys:[topic+":"+state.duelId],arguments:[
      JSON.stringify(state),String(ttl),topic,state.duelId,
    ]}).catch(() => {});
  }

  io.use(async (socket,next) => {
    try {
      const id:unknown = socket.handshake.auth.duelId;
      if (typeof id !== "string" || !duelIdPattern.test(id)) throw new DuelError("invalid_id");
      const actor = await authenticate(socket.request);
      if (!actor) throw new DuelError("unauthenticated");
      await roundClock(pool,id,actor);
      socket.data.duelId = id.toLowerCase();
      next();
    } catch (e) { next(Error(e instanceof DuelError ? e.code : "unavailable")); }
  });
  io.on("connection", socket => {
    const id:string = socket.data.duelId;
    void socket.join(id);
    async function command(round:unknown, ack:unknown, ready:boolean) {
      if (typeof ack !== "function") return;
      try {
        if (ready && (!Number.isInteger(round) || typeof round !== "number")) throw new DuelError("invalid_round");
        const actor = await authenticate(socket.request);
        if (!actor) throw new DuelError("unauthenticated");
        const result = await roundClock(pool,id,actor,ready ? round as number : undefined);
        if (result.changed) changed(result.state);
        ack({state:result.state});
      } catch (e) { ack({error:e instanceof DuelError ? e.code : "unavailable"}); }
    }
    socket.on("round:sync", ack => void command(null,ack,false));
    socket.on("round:ready", (round,ack) => void command(round,ack,true));
  });
  return changed;
}
