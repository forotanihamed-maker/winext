import { createHash, createHmac, randomUUID } from "node:crypto";
import { openAsBlob } from "node:fs";
import { copyFile, mkdir, open, rename, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { AuthError } from "./auth-error.ts";
import type { ByteRange, MediaSpec } from "./media-policy.ts";

type UploadForm = { method: "POST"; url: string; fields: Record<string, string> };
export type MediaStore = {
  form?: (key: string, spec: MediaSpec, expires: Date) => UploadForm;
  head(key: string, size: number): Promise<void>;
  read(key: string, size: number, range?: ByteRange): Promise<Readable>;
  write(key: string, file: string, spec: MediaSpec): Promise<void>;
  remove(key: string): Promise<void>;
};
const unavailable = () => new AuthError(503, "media_storage_unavailable");
const missing = () => new AuthError(409, "media_upload_missing");
const project = fileURLToPath(new URL("../../", import.meta.url));

export function localMediaStore(root: string): MediaStore {
  const inside = (parent: string, path: string) => {
    const part = relative(parent, path);
    return !part || (part !== ".." && !part.startsWith(".." + sep) && !isAbsolute(part));
  };
  if (!isAbsolute(root) || inside(project, root) || inside(root, project))
    throw new Error("Use a private media directory outside the web project");
  function path(key: string) {
    if (!/^(stage|objects)\/[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid private object key");
    return join(root, ...key.split("/"));
  }
  return {
    async head(key, size) {
      const file = await stat(path(key));
      if (!file.isFile() || file.size !== size) throw unavailable();
    },
    async read(key, size, range) {
      const handle = await open(path(key), "r").catch((err) => {
        throw err.code === "ENOENT" ? missing() : unavailable();
      });
      try {
        if ((await handle.stat()).size !== size) throw new AuthError(422, "media_integrity_mismatch");
        return handle.createReadStream(range);
      } catch (error) {
        await handle.close();
        throw error;
      }
    },
    async write(key, source) {
      const target = path(key),
        temp = target + "." + randomUUID() + ".tmp";
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      try {
        await copyFile(source, temp);
        await rename(temp, target);
      } finally {
        await rm(temp, { force: true });
      }
    },
    async remove(key) {
      await rm(path(key), { force: true });
    }
  };
}

const emptyHash = createHash("sha256").digest("hex");
const hmac = (key: string | Buffer, value: string) => createHmac("sha256", key).update(value).digest();
function signing(secret: string, region: string, date: Date) {
  const timestamp = date.toISOString().replace(/[-:]|\.\d{3}/g, ""),
    day = timestamp.slice(0, 8);
  const scope = day + "/" + region + "/s3/aws4_request";
  const key = hmac(hmac(hmac(hmac("AWS4" + secret, day), region), "s3"), "aws4_request");
  return { timestamp, scope, key };
}

// Only fixed path-style bucket/object requests and a constrained upload policy
// are signed. No read credentials or presigned read URL are returned to clients.
function s3MediaStore(env: NodeJS.ProcessEnv): MediaStore {
  const endpoint = new URL(env.WINEXT_S3_ENDPOINT ?? "");
  const bucket = env.WINEXT_S3_BUCKET,
    region = env.WINEXT_S3_REGION,
    access = env.WINEXT_S3_ACCESS_KEY,
    secret = env.WINEXT_S3_SECRET_KEY,
    token = env.WINEXT_S3_SESSION_TOKEN;
  if (
    !bucket ||
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) ||
    bucket.includes("..") ||
    !region ||
    !/^[a-z0-9-]+$/.test(region) ||
    !access ||
    !secret ||
    endpoint.username ||
    endpoint.password ||
    endpoint.hash ||
    endpoint.search ||
    endpoint.pathname !== "/" ||
    (endpoint.protocol !== "https:" &&
      !(endpoint.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)))
  ) {
    throw new Error("Invalid private S3 media configuration");
  }
  const base = endpoint.origin + "/" + bucket;
  async function request(
    method: "GET" | "HEAD" | "PUT" | "DELETE",
    key: string,
    hash: string,
    extra: Record<string, string>,
    body?: Blob
  ) {
    const url = new URL(base + "/" + key);
    const sign = signing(secret!, region!, new Date());
    const headers: Record<string, string> = {
      host: url.host,
      "x-amz-content-sha256": hash,
      "x-amz-date": sign.timestamp,
      ...extra
    };
    if (token) headers["x-amz-security-token"] = token;
    const names = Object.keys(headers).sort(),
      signed = names.join(";");
    const canonical = [
      method,
      url.pathname,
      "",
      names.map((n) => n + ":" + headers[n] + "\n").join(""),
      signed,
      hash
    ].join("\n");
    const toSign = [
      "AWS4-HMAC-SHA256",
      sign.timestamp,
      sign.scope,
      createHash("sha256").update(canonical).digest("hex")
    ].join("\n");
    headers.authorization =
      "AWS4-HMAC-SHA256 Credential=" +
      access +
      "/" +
      sign.scope +
      ", SignedHeaders=" +
      signed +
      ", Signature=" +
      hmac(sign.key, toSign).toString("hex");
    let response: Response;
    try {
      response = await fetch(url, { method, headers, body, redirect: "error", signal: AbortSignal.timeout(600_000) });
    } catch {
      throw unavailable();
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404 && method === "GET") throw missing();
      throw unavailable();
    }
    return response;
  }
  return {
    form(key, spec, expires) {
      const { scope, timestamp, key: signingKey } = signing(secret, region, new Date());
      const fields: Record<string, string> = {
        key,
        "Content-Type": spec.contentType,
        "x-amz-algorithm": "AWS4-HMAC-SHA256",
        "x-amz-credential": access + "/" + scope,
        "x-amz-date": timestamp
      };
      if (token) fields["x-amz-security-token"] = token;
      const conditions = [
        { bucket },
        ...Object.entries(fields).map(([k, v]) => ({ [k]: v })),
        ["content-length-range", spec.byteSize, spec.byteSize]
      ];
      const policy = Buffer.from(JSON.stringify({ expiration: expires.toISOString(), conditions })).toString("base64");
      return {
        method: "POST",
        url: base,
        fields: { ...fields, policy, "x-amz-signature": hmac(signingKey, policy).toString("hex") }
      };
    },
    async head(key, size) {
      const response = await request("HEAD", key, emptyHash, {});
      if (Number(response.headers.get("content-length")) !== size || response.headers.has("content-encoding"))
        throw unavailable();
    },
    async read(key, size, range) {
      const response = await request(
        "GET",
        key,
        emptyHash,
        range ? { range: "bytes=" + range.start + "-" + range.end } : {}
      );
      const length = range ? range.end - range.start + 1 : size;
      if (
        !response.body ||
        Number(response.headers.get("content-length")) !== length ||
        response.status !== (range ? 206 : 200) ||
        response.headers.has("content-encoding") ||
        (range && response.headers.get("content-range") !== "bytes " + range.start + "-" + range.end + "/" + size)
      ) {
        await response.body?.cancel();
        throw new AuthError(422, "media_integrity_mismatch");
      }
      return Readable.from(response.body, { objectMode: false });
    },
    async write(key, file, spec) {
      const response = await request(
        "PUT",
        key,
        spec.sha256,
        { "content-type": spec.contentType },
        await openAsBlob(file, { type: spec.contentType })
      );
      await response.body?.cancel();
    },
    async remove(key) {
      const response = await request("DELETE", key, emptyHash, {});
      await response.body?.cancel();
    }
  };
}

export function configuredMedia(env: NodeJS.ProcessEnv = process.env) {
  const mode = env.WINEXT_MEDIA_STORE || "local";
  if (!["s3", "local"].includes(mode)) throw new Error("Invalid WINEXT_MEDIA_STORE");
  const localDefault = resolve(env.LOCALAPPDATA || join(homedir(), ".local", "share"), "WINEXT", "private-media");
  const store = mode === "s3" ? s3MediaStore(env) : localMediaStore(env.WINEXT_MEDIA_DIR || localDefault);
  return { store, ffmpeg: env.WINEXT_FFMPEG || "ffmpeg" };
}
export type MediaConfig = ReturnType<typeof configuredMedia>;
