import { accountApi } from "../account/api";

type UploadTarget =
  | { method: "PUT"; path: string }
  | { method: "POST"; url: string; fields: Record<string, string> };

export async function uploadEvidence(id: string, file: File, purpose: "exercise_report" | "performance_photo" | "souvenir" | "challenge_logo" | "challenge_intro" | "challenge_lesson") {
  const contentType = file.type;
  const isVideo = purpose !== "performance_photo" && purpose !== "challenge_logo";
  const types = isVideo
    ? ["video/mp4", "video/quicktime", "video/webm"]
    : ["image/jpeg", "image/png", "image/webp"];
  if (!types.includes(contentType)) throw new Error("فرمت فایل انتخابی پشتیبانی نمی‌شود.");
  if (!file.size || file.size > (isVideo ? 500 : 12) * 1024 * 1024)
    throw new Error(
      isVideo ? "حجم ویدئو باید بین صفر و ۵۰۰ مگابایت باشد." : "حجم عکس باید بین صفر و ۱۲ مگابایت باشد."
    );
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const route = "/media/" + id;
  const { upload } = await accountApi<{ upload: UploadTarget | null }>(route, "PUT", {
    purpose,
    contentType,
    byteSize: file.size,
    sha256,
  });
  if (!upload) return;
  const form = new FormData();
  if (upload.method === "POST") {
    for (const [key, value] of Object.entries(upload.fields)) form.append(key, value);
    form.append("file", file);
  }
  const response = await fetch(upload.method === "POST" ? upload.url : "/api" + upload.path, {
    method: upload.method,
    body: upload.method === "POST" ? form : file,
    credentials: upload.method === "POST" ? "omit" : "same-origin",
    headers: upload.method === "PUT" ? { "X-Winext-Client": "web", "Content-Type": contentType } : undefined,
    signal: AbortSignal.timeout(10 * 60 * 1000),
  });
  if (!response.ok) throw new Error("بارگذاری فایل کامل نشد. دوباره تلاش کنید.");
  // Inspecting a large video and moving it into private storage may exceed a normal API timeout.
  await accountApi(route + "/complete", "POST", undefined, 10 * 60 * 1000);
}

export const activityUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function activitySignIn(next: "records" | "companions", invite?: string) {
  if (location.hostname === "appassets.androidplatform.net") return "/online-achievements?view=" + next;
  return "?" + new URLSearchParams({ view: "account", next, ...(invite ? { invite } : {}) });
}
