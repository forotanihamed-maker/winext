import type { IncomingMessage } from "node:http";
import { AuthError } from "./identity.ts";

export async function readBody(req: IncomingMessage, keys: string[], maxBytes = 4096) {
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") throw new AuthError(415,"json_required");
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    if ((size += chunk.length)>maxBytes) { req.resume(); throw new AuthError(413,"body_too_large"); }
    chunks.push(chunk);
  }
  let value: unknown;
  try { value = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new AuthError(400,"invalid_json"); }
  if (!value || Array.isArray(value) || typeof value!=="object" || Object.keys(value).some(k=>!keys.includes(k))) {
    throw new AuthError(400,"invalid_fields");
  }
  return value as Record<string,unknown>;
}

