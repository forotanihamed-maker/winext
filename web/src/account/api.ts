export type Profile = { displayName: string | null; birthDate: string | null; avatarJpeg?: string | null };
const messages: Record<string, string> = {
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
export async function accountApi<T>(
  path: string,
  method = "GET",
  data?: object,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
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
    const value = await response.json();
    if (!response.ok) throw new RequestError(response.status, value.error);
    return value;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(0, "network");
  } finally {
    clearTimeout(timer);
  }
}
