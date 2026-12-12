import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { open, readFile } from "node:fs/promises";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { AuthError } from "./auth-error.ts";
import { validateDuration, type MediaSpec } from "./media-policy.ts";

const execute = promisify(execFile);
export async function spoolMedia(source: Readable, file: string, spec: MediaSpec, signal: AbortSignal) {
  const hash = createHash("sha256");
  let bytes = 0;
  const measure = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      if (bytes > spec.byteSize) {
        done(new AuthError(413, "media_size_mismatch"));
        return;
      }
      hash.update(chunk);
      done(null, chunk);
    }
  });
  await pipeline(source, measure, createWriteStream(file, { flags: "wx", mode: 0o600 }), { signal });
  if (bytes !== spec.byteSize || hash.digest("hex") !== spec.sha256)
    throw new AuthError(422, "media_integrity_mismatch");
}

function demuxer(bytes: Buffer, spec: MediaSpec) {
  const text = (offset: number, length: number) => bytes.toString("latin1", offset, offset + length);
  switch (spec.contentType) {
    case "image/jpeg":
      if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "jpeg_pipe";
      break;
    case "image/png":
      if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "png_pipe";
      break;
    case "image/webp":
      if (
        text(0, 4) === "RIFF" &&
        text(8, 4) === "WEBP" &&
        bytes.readUInt32LE(4) + 8 === spec.byteSize &&
        !(text(12, 4) === "VP8X" && bytes[20] & 2)
      )
        return "webp_pipe";
      break;
    case "video/webm":
      if (
        bytes.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex")) &&
        bytes.indexOf(Buffer.from("4282847765626d", "hex")) >= 0
      )
        return "matroska";
      break;
    case "video/mp4":
    case "video/quicktime": {
      const brand = text(8, 4);
      if (
        text(4, 4) === "ftyp" &&
        (spec.contentType === "video/quicktime"
          ? brand === "qt  "
          : /^(isom|iso[2-9]|mp4[12]|avc1|hvc1|hev1|M4V |MSNV|dash)$/.test(brand))
      )
        return "mov";
    }
  }
  throw new AuthError(415, "media_type_mismatch");
}

// A decoder can return a frame from an unfinished file, or only the first frame
// of an animation. Photo uploads must contain exactly one complete still image.
function checkStill(bytes: Buffer, format: string) {
  if (format === "jpeg_pipe" && bytes.subarray(-2).equals(Buffer.from([0xff, 0xd9]))) return;
  if (format === "webp_pipe") {
    let position = 12;
    while (position + 8 <= bytes.length) {
      const chunk = bytes.toString("ascii", position, position + 4);
      if (chunk === "ANIM" || chunk === "ANMF") break;
      const size = bytes.readUInt32LE(position + 4);
      position += 8 + size + (size % 2);
      if (position === bytes.length) return;
    }
  }
  if (format === "png_pipe") {
    let position = 8;
    while (position + 12 <= bytes.length) {
      const size = bytes.readUInt32BE(position);
      const chunk = bytes.toString("ascii", position + 4, position + 8);
      if ((position === 8 && (chunk !== "IHDR" || size !== 13)) || chunk === "acTL") break;
      position += 12 + size;
      if (chunk === "IEND") {
        if (size === 0 && position === bytes.length) return;
        break;
      }
    }
  }
  throw new AuthError(422, "invalid_media_content");
}

export async function inspectMedia(file: string, spec: MediaSpec, binary: string) {
  const input = await open(file, "r");
  const bytes = Buffer.alloc(Math.min(spec.byteSize, 4096));
  try {
    await input.read(bytes, 0, bytes.length, 0);
  } finally {
    await input.close();
  }
  const format = demuxer(bytes, spec);
  const photo = spec.contentType.startsWith("image/");
  if (photo) checkStill(await readFile(file), format);
  // Select the demuxer before opening any data. MOV external references and network
  // protocols remain disabled. Decode to a null sink; the original is kept intact.
  const args = [
    "-nostdin",
    "-hide_banner",
    "-loglevel",
    "info",
    "-xerror",
    "-nostats",
    "-stats_period",
    "10",
    "-progress",
    "pipe:1",
    "-protocol_whitelist",
    "file",
    "-format_whitelist",
    format === "matroska" ? "matroska,webm" : format,
    "-f",
    format,
    ...(format === "mov" ? ["-enable_drefs", "0", "-use_absolute_path", "0"] : []),
    "-threads",
    "1",
    "-max_pixels",
    "67108864",
    "-err_detect",
    "explode",
    "-i",
    file,
    "-map",
    "0:V",
    "-map",
    "0:a?",
    "-fps_mode",
    "passthrough",
    "-threads",
    "1",
    "-f",
    "null",
    "-"
  ];
  let stdout: string, stderr: string;
  try {
    ({ stdout, stderr } = await execute(binary, args, {
      encoding: "utf8",
      windowsHide: true,
      timeout: 300000,
      killSignal: "SIGKILL",
      maxBuffer: 256 * 1024,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        TMPDIR: process.env.TMPDIR,
        AV_LOG_FORCE_NOCOLOR: "1"
      }
    }));
  } catch (error) {
    if (error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "EACCES")) {
      throw new AuthError(503, "media_inspector_unavailable");
    }
    throw new AuthError(422, "invalid_media_content");
  }
  const frames = Number([...stdout.matchAll(/^frame=(\d+)\s*$/gm)].at(-1)?.[1]);
  if (!frames || !stdout.includes("progress=end") || (photo && frames !== 1))
    throw new AuthError(422, "invalid_media_content");
  if (photo) return null;
  const header = /^\s*Duration:\s*(\d+):(\d\d):(\d\d(?:\.\d+)?)/m.exec(stderr);
  const declared = header ? (Number(header[1]) * 3600 + Number(header[2]) * 60 + Number(header[3])) * 1000 : 0;
  const observed = Math.max(0, ...Array.from(stdout.matchAll(/^out_time_us=(\d+)\s*$/gm), (m) => Number(m[1]) / 1000));
  const durationMs = Math.round(Math.max(declared, observed));
  validateDuration(spec.purpose, durationMs);
  return durationMs;
}
