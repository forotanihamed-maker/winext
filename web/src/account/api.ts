export type Profile = { displayName: string | null; birthDate: string | null; avatarJpeg?: string | null };
const messages: Record<string, string> = {
  challenge_changed: "چالش در جای دیگری تغییر کرده است. صفحه را تازه کنید و دوباره ویرایش کنید.",
  challenge_media_unavailable: "یکی از فایل‌های چالش در دسترس نیست یا در چالش دیگری استفاده شده است.",
  invalid_calendar: "برای هر روز یک جلسه تکمیل کنید. مدت چالش نباید از دورهٔ ماندگاری بیشتر باشد.",
  invalid_start: "تاریخ و ساعت شروع را بررسی کنید.",
  challenge_expired: "دورهٔ این چالش تمام شده است. زمان شروع باید اصلاح شود.",
  challenge_revision_conflict: "نسخهٔ چالش تغییر کرده است. دوباره آن را از فهرست باز کنید.",
  challenge_logo_required: "پیش از تأیید، لوگوی طراحی‌شده را بارگذاری کنید.",
  paid_plan_required: "ارسال چالش عمومی به اشتراک پرو یا پرو+ نیاز دارد.",
  plus_required: "ماندگاری یک‌ساله مخصوص اشتراک پرو+ است.",
  public_challenge_quota_reached: "سهمیهٔ ساخت چالش عمومی این ماه تمام شده است.",
  invalid_exercises: "تعداد و نوع گزارش تمرین‌ها را بررسی کنید.",
  media_too_long: "مدت فیلم از حد مجاز بیشتر است.",
  support_requires_media: "برای ارسال به پشتیبانی، هم لوگو و هم فیلم یادگاری لازم است.",
  challenge_not_found: "چالش یا روز انتخابی در دسترس نیست.",
  invalid_challenge_days: "تعداد روزهای چالش معتبر نیست.",
  media_busy: "سرویس بارگذاری مشغول است. کمی بعد دوباره تلاش کنید.",
  companion_unavailable: "این دعوت معتبر نیست، منقضی شده یا پیش‌تر پذیرفته شده است.",
  invalid_record: "حرکت و مقدار رکورد را بررسی کن.",
  record_media_unavailable: "ویدئوی رکورد آماده نیست یا قبلاً با مشخصات دیگری ثبت شده است.",
  record_review_unavailable: "این رکورد دیگر در انتظار بررسی نیست.",
  achievements_unavailable: "دریافت اطلاعات ممکن نشد. دوباره تلاش کن.",
  duel_creation_not_allowed: "ساخت دوئل در دورهٔ آزمایشی یا با اشتراک ویژه در دسترس است.",
  duel_quota_reached: "سهمیهٔ دوئل امروز شما تمام شده است.",
  opponent_duel_quota_reached: "سهمیهٔ دوئل امروز حریف تمام شده است.",
  duel_full: "این دوئل قبلاً پذیرفته شده است.", room_closed:"مهلت پذیرش تمام شده یا میزبان دوئل را لغو کرده است.",
  duel_not_found:"این دعوت در دسترس نیست.", self_accept:"سازنده نمی‌تواند حریف خودش باشد.",
  time_passed:"ساعت انتخابی گذشته است؛ ساعت جدیدی انتخاب کنید.", invalid_rules:"تنظیمات دوئل معتبر نیست.",
  invalid_phone: "شمارهٔ موبایل معتبر وارد کنید.",
  invalid_verification: "کد شش‌رقمی وارد کنید.",
  invalid_code: "کد اشتباه است یا مهلت آن گذشته است.",
  rate_limited: "کمی صبر کنید و دوباره امتحان کنید.",
  sms_unavailable: "ارسال پیامک فعلاً در دسترس نیست.",
  invalid_birth_date: "تاریخ تولد معتبر وارد کنید.",
  invalid_field: "مقدار واردشده معتبر نیست.",
  unauthenticated: "برای ادامه دوباره وارد شوید.",
};
export class RequestError extends Error {
  status: number;
  constructor(status: number, code: string) {
    super(
      messages[code] ?? "ارتباط با سرویس حساب برقرار نشد. دوباره امتحان کنید.",
    );
    this.status = status;
  }
}
// This hint contains no credentials or account data; the server still checks the session on /me.
const accountHint = "winext:known-session";
export function hasAccountSession() {
  try { return localStorage.getItem(accountHint) === "1"; } catch { return false; }
}
function rememberSession(active: boolean) {
  try { if (active) localStorage.setItem(accountHint, "1"); else localStorage.removeItem(accountHint); } catch { /* Storage is optional. */ }
}

export async function accountApi<T>(
  path: string,
  method = "GET",
  data?: object,
  timeoutMs = 12000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("/api" + path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "X-Winext-Client": "web",
        ...(data ? { "Content-Type": "application/json" } : {}),
      },
      signal: controller.signal,
      body: data ? JSON.stringify(data) : undefined,
    });
    if (response.status === 401) rememberSession(false);
    const value = await response.json();
    if (!response.ok) throw new RequestError(response.status, value.error);
    if (path === "/me" || path === "/auth/otp/verify") rememberSession(true);
    if (path === "/auth/logout") rememberSession(false);
    return value;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(0, "network");
  } finally {
    clearTimeout(timer);
  }
}
