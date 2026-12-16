import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { AuthError } from "./auth-error.ts";
import { fixedSpec, personalSpec, publicSpec, reviewSpec, revision } from "./challenge-policy.ts";
import { listPublic, publicDetail, reviewPublic, submitPublic } from "./public-challenges.ts";
import { acknowledgePersonal, fixedDay, getPersonal, listFixed, listPersonal, publishFixed, savePersonal, supportQueue } from "./challenges.ts";
import type { Authenticate } from "./duel-http.ts";
import { mediaUuid } from "./media-policy.ts";
import { readBody } from "./read-body.ts";

export async function handleChallenges(req: IncomingMessage, res: ServerResponse, pool: Pool, authenticate: Authenticate, path: string) {
  const reply = (status: number, data: unknown) => res.writeHead(status).end(JSON.stringify(data));
  const match = /^\/(admin\/fixed-challenges|fixed-challenges|me\/personal-challenges|admin\/personal-challenges|(?:(?:me|admin)\/)?public-challenges)(?:\/([^/]+)(?:\/(join|review|days\/[1-9]\d{0,9}))?)?$/.exec(path);
  try {
    if (!match) throw new AuthError(404, "not_found");
    const [, resource, rawId, action] = match;
    const user = (await authenticate(req))?.toLowerCase();
    if (!user || !mediaUuid.test(user)) throw new AuthError(401, "unauthenticated");
    const id = rawId?.toLowerCase();
    if (id && !mediaUuid.test(id)) throw new AuthError(400, "invalid_id");
    const query = new URLSearchParams(req.url?.split("?")[1]);
    const after = query.get("after");
    if (query.size && (id || query.size !== 1 || !after || !mediaUuid.test(after)))
      throw new AuthError(400, "invalid_cursor");
    function allow(...methods: string[]) {
      if (methods.includes(req.method ?? "")) return;
      res.setHeader("Allow", methods.join(", "));
      throw new AuthError(405, "method_not_allowed");
    }
    if (resource === "public-challenges" && !action) {
      allow("GET");
      reply(200, id ? await publicDetail(pool,user,id) : await listPublic(pool,user,after));
    } else if (id && resource === "me/public-challenges" && !action) {
      allow("PUT");
      const spec = publicSpec(await readBody(req, [
        "revision","title","category","introId","logoId","logoRequested","startsAt","months","lessons"
      ], 2 * 1024 * 1024));
      reply(200, await submitPublic(pool,user,id,spec));
    } else if (id && resource === "admin/public-challenges" && action === "review") {
      allow("PUT");
      const spec = reviewSpec(await readBody(req, ["revision","decision","note","logoId"],8192));
      reply(200, await reviewPublic(pool,user,id,spec));
    } else if (!id && !resource.endsWith("public-challenges") && resource !== "admin/fixed-challenges") {
      allow("GET");
      const read = resource === "fixed-challenges" ? listFixed :
        resource === "me/personal-challenges" ? listPersonal : supportQueue;
      reply(200, await read(pool, user, after));
    } else if (id && resource === "admin/fixed-challenges" && !action) {
      allow("PUT");
      const spec = fixedSpec(await readBody(req, ["title","category","calendar"], 1024 * 1024));
      reply(200, await publishFixed(pool,user,id,spec));
    } else if (id && resource === "fixed-challenges" && (action === "join" || action?.startsWith("days/"))) {
      const join = action === "join";
      allow(join ? "PUT" : "GET");
      const day = join ? 1 : Number(action.slice(5));
      if (day > 2147483647) throw new AuthError(400, "invalid_day");
      if (join && (req.headers["transfer-encoding"] || Number(req.headers["content-length"]) > 0)) await readBody(req, []);
      reply(200, await fixedDay(pool,user,id,day,join));
    } else if (id && resource === "me/personal-challenges" && !action) {
      allow("GET", "PUT");
      if (req.method === "GET") reply(200, await getPersonal(pool,user,id));
      else {
        const spec = personalSpec(await readBody(req, [
          "goal","rules","level","category","days","logoId","souvenirId","sendToSupport","revision"
        ], 32768));
        reply(200, await savePersonal(pool,user,id,spec));
      }
    } else if (id && resource === "admin/personal-challenges" && action === "review") {
      allow("PUT");
      reply(200, await acknowledgePersonal(pool,user,id,revision((await readBody(req, ["revision"])).revision)));
    } else throw new AuthError(404, "not_found");
  } catch (error) {
    if (error instanceof AuthError) reply(error.status, { error: error.message });
    else {
      console.error("Challenge request failed", { resource: match?.[1], method: req.method });
      reply(500, { error: "internal_error" });
    }
  }
}
