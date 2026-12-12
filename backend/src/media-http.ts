import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Pool } from "pg";
import { AuthError } from "./auth-error.ts";
import type { Authenticate } from "./duel-http.ts";
import {
  completeMedia,
  listOwnMedia,
  mediaInfo,
  readableMedia,
  releaseMedia,
  removeMedia,
  reserveMedia,
  submitMedia,
  uploadLocal
} from "./media.ts";
import { mediaRange, mediaSpec, mediaUuid } from "./media-policy.ts";
import type { MediaConfig } from "./media-store.ts";
import { readBody } from "./read-body.ts";

const methods = {
  library: ["GET"],
  asset: ["GET", "PUT", "DELETE"],
  upload: ["PUT"],
  complete: ["POST"],
  content: ["GET", "HEAD"],
  submission: ["PUT", "DELETE"],
  publication: ["PUT", "DELETE"]
} as const;
function instant(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  )
    throw new AuthError(400, "invalid_media_window");
  return new Date(value);
}
export async function handleMedia(
  req: IncomingMessage,
  res: ServerResponse,
  pool: Pool,
  config: MediaConfig,
  authenticate: Authenticate,
  playbackSession: Authenticate,
  path: string
) {
  const match = /^\/media\/([^/]+)(?:\/(upload|complete|content|submission|publication))?$/.exec(path);
  const action = (path === "/me/media" ? "library" : (match?.[2] ?? "asset")) as keyof typeof methods;
  const json = (status: number, body: unknown) => res.writeHead(status).end(JSON.stringify(body));
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  try {
    if (!match && action !== "library") throw new AuthError(404, "not_found");
    const allowed: readonly string[] = methods[action];
    if (!allowed.includes(req.method ?? "")) {
      res.setHeader("Allow", allowed.join(", "));
      throw new AuthError(405, "method_not_allowed");
    }
    const user = (await (action === "content" ? playbackSession : authenticate)(req))?.toLowerCase();
    if (!user || !mediaUuid.test(user)) throw new AuthError(401, "unauthenticated");
    if (action === "library") {
      const query = new URLSearchParams(req.url?.split("?")[1]);
      const before = query.get("before");
      if ((before !== null && !mediaUuid.test(before)) || query.size > (before === null ? 0 : 1))
        throw new AuthError(400, "invalid_media_cursor");
      json(200, await listOwnMedia(pool, user, before));
      return;
    }
    const id = match![1].toLowerCase();
    if (!mediaUuid.test(id)) throw new AuthError(400, "invalid_id");
    if (action === "asset" && req.method === "PUT") {
      const spec = mediaSpec(await readBody(req, ["purpose", "contentType", "byteSize", "sha256"]));
      json(200, await reserveMedia(pool, config.store, user, id, spec));
    } else if (action === "asset" && req.method === "DELETE") {
      await removeMedia(pool, config.store, user, id);
      res.writeHead(204).end();
    } else if (action === "upload") {
      if (req.headers["content-encoding"] && req.headers["content-encoding"] !== "identity")
        throw new AuthError(415, "unsupported_encoding");
      await uploadLocal(pool, config.store, user, id, req.headers["content-type"], req.headers["content-length"], () =>
        Readable.from(req.iterator({ destroyOnReturn: false }))
      );
      res.writeHead(204).end();
    } else if (action === "complete") {
      if (req.headers["transfer-encoding"] || Number(req.headers["content-length"]) > 0) await readBody(req, []);
      json(200, await completeMedia(pool, config, user, id));
    } else if (action === "submission") {
      let challenge: string | null = null;
      if (req.method === "PUT") {
        const { challengeId } = await readBody(req, ["challengeId"]);
        if (typeof challengeId !== "string" || !mediaUuid.test(challengeId))
          throw new AuthError(400, "invalid_challenge");
        challenge = challengeId.toLowerCase();
      }
      await submitMedia(pool, user, id, challenge);
      res.writeHead(204).end();
    } else if (action === "publication") {
      let window = null;
      if (req.method === "PUT") {
        const data = await readBody(req, ["availableFrom", "availableUntil"]);
        window = { from: instant(data.availableFrom), until: instant(data.availableUntil) };
      }
      await releaseMedia(pool, user, id, window);
      res.writeHead(204).end();
    } else {
      const row = await readableMedia(pool, user, id);
      if (action !== "content") {
        json(200, mediaInfo(row));
        return;
      }
      if (!row.readyAt) throw new AuthError(409, "media_not_ready");
      let range;
      try {
        range = mediaRange(req.headers.range, row.byteSize);
      } catch (error) {
        res.setHeader("Content-Range", "bytes */" + row.byteSize);
        throw error;
      }
      const size = range ? range.end - range.start + 1 : row.byteSize;
      let stream;
      const objectKey = "objects/" + row.objectId;
      try {
        if (req.method === "HEAD") await config.store.head(objectKey, row.byteSize);
        else stream = await config.store.read(objectKey, row.byteSize, range);
      } catch {
        throw new AuthError(503, "media_storage_unavailable");
      }
      if (range) res.setHeader("Content-Range", "bytes " + range.start + "-" + range.end + "/" + row.byteSize);
      res.writeHead(range ? 206 : 200, {
        "Content-Type": row.contentType,
        "Content-Length": size,
        "Accept-Ranges": "bytes",
        "Content-Disposition": "inline",
        "Content-Security-Policy": "default-src 'none'; sandbox"
      });
      if (stream) await pipeline(stream, res);
      else res.end();
    }
  } catch (error) {
    if (res.destroyed || res.headersSent) {
      res.destroy();
      return;
    }
    if (!req.complete) req.resume();
    if (error instanceof AuthError) {
      if (error.message === "media_busy") res.setHeader("Retry-After", "3");
      json(error.status, { error: error.message });
    } else {
      console.error("Media operation failed", { action });
      json(503, { error: "media_operation_unavailable" });
    }
  }
}
