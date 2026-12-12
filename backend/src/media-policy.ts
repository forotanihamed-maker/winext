import { AuthError } from "./auth-error.ts";

export const mediaUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const mediaTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/quicktime",
  "video/webm"
] as const;
export type MediaType = (typeof mediaTypes)[number];
const purposes = {
  exercise_report: { kind: "either", seconds: null },
  performance_photo: { kind: "image", seconds: null },
  souvenir: { kind: "video", seconds: 180 },
  challenge_logo: { kind: "image", seconds: null },
  challenge_intro: { kind: "video", seconds: 120 },
  challenge_lesson: { kind: "video", seconds: 900 }
} as const;
export type Purpose = keyof typeof purposes;
export type MediaSpec = { purpose: Purpose; contentType: MediaType; byteSize: number; sha256: string };

export function mediaSpec(input: Record<string, unknown>): MediaSpec {
  const { purpose, contentType, byteSize, sha256 } = input;
  if (typeof purpose !== "string" || !Object.hasOwn(purposes, purpose))
    throw new AuthError(400, "invalid_media_purpose");
  const selected = purpose as Purpose;
  const type = mediaTypes.find((t) => t === contentType);
  const { kind } = purposes[selected];
  if (!type || (kind !== "either" && !type.startsWith(kind + "/"))) throw new AuthError(415, "unsupported_media_type");
  if (
    typeof byteSize !== "number" ||
    !Number.isSafeInteger(byteSize) ||
    byteSize < 1 ||
    typeof sha256 !== "string" ||
    !/^[0-9a-f]{64}$/.test(sha256)
  )
    throw new AuthError(400, "invalid_media_manifest");
  if (byteSize > (type.startsWith("image/") ? 12 : 500) * 1024 * 1024) throw new AuthError(413, "media_too_large");
  return { purpose: selected, contentType: type, byteSize, sha256 };
}

export function validateDuration(purpose: Purpose, ms: number) {
  const seconds = purposes[purpose].seconds;
  if (!Number.isSafeInteger(ms) || ms < 1 || ms > 2147483647) throw new AuthError(422, "invalid_media_duration");
  if (seconds !== null && ms > seconds * 1000) throw new AuthError(422, "media_too_long");
}

export type ByteRange = { start: number; end: number };
export function mediaRange(header: string | undefined, size: number): ByteRange | undefined {
  if (header === undefined) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) throw new AuthError(416, "invalid_media_range");
  const a = Number(match[1]),
    b = Number(match[2]);
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) throw new AuthError(416, "invalid_media_range");
  const start = match[1] ? a : Math.max(0, size - b);
  const end = match[1] && match[2] ? Math.min(b, size - 1) : size - 1;
  if (start >= size || end < start) throw new AuthError(416, "invalid_media_range");
  return { start, end };
}
