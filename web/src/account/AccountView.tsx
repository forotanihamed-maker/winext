import { useEffect, useState } from "react";
import { profileMenuIsOpen, readProfileScreen, subscribeProfile } from "../profile/navigation";
import { HelpLink } from "../help/HelpLink";
import { duelQuery } from "../duels/links";
import { readHelp, subscribeHelp } from "../help/navigation";
import type { FormEvent } from "react";
import { accountApi, RequestError } from "./api";
import type { Profile } from "./api";
import { digits, isoBirthDate, jalaliDate } from "./calendar";
import { BirthField } from "./BirthField";
import { OnboardingHeader, OtpField, PhotoField } from "./Onboarding";
import { thumbnail } from "./thumbnail";
import type { Stage } from "./Onboarding";
import { hubUrl } from "../progress/navigation";
import { invitationPattern } from "../progress/challengeAccess";
import "./account.css";

type Step = "loading" | Stage;
const titles = {
  phone: "ورود به وینکست",
  code: "تأیید شماره موبایل",
  profile: "تکمیل پروفایل",
};
function localNumber(value: string) {
  return digits(value)
    .replace(/[\s-]/g, "")
    .replace(/^(?:\+98|0098|0)(?=9)/, "");
}
const query = new URLSearchParams(location.search);
const inviteItem=query.get("item") ?? "", inviteCode=query.get("inv") ?? "";
const companionInvite = query.get("invite") ?? "";
const afterLogin = query.get("next") === "records" ? "?view=records"
  : query.get("next") === "companions" ? "?view=companions" + (/^[a-f0-9-]{36}$/i.test(companionInvite) ? "&invite=" + companionInvite : "")
  : query.get("next") === "duels" ? "?view=duels"+duelQuery(query)
  : query.get("next")==="challenge" && (["domino","morning"].includes(inviteItem) || /^published:[a-f0-9-]{36}$/i.test(inviteItem))
    ? "?"+new URLSearchParams({view:"progress",screen:"intro",item:inviteItem,...(invitationPattern.test(inviteCode) ? {inv:inviteCode} : {})}) : "./";
// A bookmarked guide from sign-in opens offline without fetching a private profile.
export default function AccountEntry({ destination }: { destination: string }) {
  const [ready, setReady] = useState(() => !readHelp() && !profileMenuIsOpen() && !readProfileScreen());
  useEffect(() => {
    if (destination === "account" && import.meta.env.PROD && "serviceWorker" in navigator)
      void navigator.serviceWorker.register("./planner-sw.js").catch(() => {});
  }, [destination]);
  useEffect(() => {
    if (ready) return;
    const reveal = () => { if (!readHelp() && !profileMenuIsOpen() && !readProfileScreen()) setReady(true); };
    const unsubscribe = subscribeHelp(reveal);
    const unsubscribeProfile = subscribeProfile(reveal);
    reveal();
    return () => { unsubscribe(); unsubscribeProfile(); };
  }, [ready]);
  if (!ready) return null;
  return destination === "account" && query.get("mode") === "demo" ? <DemoEntry /> : <AccountView destination={destination} />;
}

function DemoEntry() {
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);
  return <main className="account-page" dir="rtl"><section className="account-card stage-code" aria-labelledby="account-title">
    <OnboardingHeader stage="demo" guestMenu={false} />
    <h1 id="account-title">ورود آزمایشی</h1>
    <p className="account-intro">برای ورود به نسخهٔ آزمایشی، کد ۱۲۳۴ را وارد کنید.</p>
    <form onSubmit={event => {
      event.preventDefault();
      if (code === "1234") location.replace("./");
      else setError(true);
    }}>
      <OtpField demo value={code} onChange={value => { setCode(value); setError(false); }} />
      {error && <p role="alert">کد آزمایشی درست نیست.</p>}
      <button className="account-action">ورود به وینکست</button>
    </form>
    <a className="account-skip" href="?view=account">بازگشت به ورود با شماره موبایل</a>
  </section></main>;
}

function AccountView({ destination }: { destination: string }) {
  const guestPlanner = destination === "account" && <>
    <a className="account-skip" href="?view=account&mode=demo">ورود آزمایشی با کد ۱۲۳۴</a>
    <a className="account-skip" href="?view=activities">نظم شخصی بدون ورود</a>
  </>;
  const [step, setStep] = useState<Step>("loading");
  const [phone, setPhone] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [birth, setBirth] = useState("");
  const [avatar, setAvatar] = useState("");
  const [changedPhoto, setChangedPhoto] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const national = localNumber(phone);
  const number =
    "+98 " + national.replace(/^(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3");

  useEffect(() => {
    if (step !== "code" || !resendAt) return;
    const timer = window.setInterval(() => {
      const stamp = Date.now();
      setNow(stamp);
      if (stamp >= resendAt) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [step, resendAt]);

  useEffect(() => {
    let active = true;
    accountApi<Profile>("/me")
      .then((user) => {
        if (!active) return;
        setError("");
        setName(user.displayName ?? "");
        setAvatar(user.avatarJpeg ?? "");
        setChangedPhoto(false);
        setBirth(
          user.birthDate
            ? jalaliDate(new Date(user.birthDate + "T00:00:00Z"))
            : "",
        );
        if (destination === "profile" || !user.displayName || !user.birthDate)
          setStep("profile");
        else if (destination === "sample") location.replace(hubUrl({ screen: "day", item: "morning" }));
        else location.replace(afterLogin);
      })
      .catch((e) => {
        if (!active) return;
        if (
          e instanceof RequestError &&
          (e.status === 401 || (destination === "account" && attempt === 0))
        )
          setStep("phone");
        else setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [destination, attempt]);

  async function sendCode() {
    if (!/^9\d{9}$/.test(national))
      throw new Error("شماره موبایل ایران را درست وارد کنید.");
    const result = await accountApi<{ challengeId: string }>(
      "/auth/otp/request",
      "POST",
      { phone: "+98" + national },
    );
    setChallengeId(result.challengeId);
    setCode("");
    setStep("code");
    const stamp = Date.now();
    setNow(stamp);
    setResendAt(stamp + 60000);
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (e) {
      if (e instanceof RequestError && e.status === 401 && step === "profile")
        setStep("phone");
      setError(e instanceof Error ? e.message : "دوباره امتحان کنید.");
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      if (step === "phone") await sendCode();
      if (step === "code") {
        await accountApi("/auth/otp/verify", "POST", { challengeId, code });
        setStep("loading");
        retry((n) => n + 1);
      }
      if (step === "profile") {
        const date = isoBirthDate(birth);
        if (!date) throw new Error("تاریخ شمسی معتبر تا امروز وارد کنید.");
        if (!name.trim()) throw new Error("نام کاربری را وارد کنید.");
        await accountApi("/me", "PATCH", {
          displayName: name.trim(),
          birthDate: date,
          ...(changedPhoto ? { avatarJpeg: avatar } : {}),
        });
        if (destination === "sample") location.replace(hubUrl({ screen: "day", item: "morning" }));
        else location.replace(afterLogin);
      }
    });
  }
  if (step === "loading")
    return (
      <main className="account-page" dir="rtl">
        <section className="account-card account-status">
          <h1>حساب کاربری</h1>
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button
                onClick={() => {
                  setError("");
                  retry((n) => n + 1);
                }}
              >
                تلاش دوباره
              </button>
            </>
          ) : (
            <p role="status">در حال دریافت حساب…</p>
          )}
          {guestPlanner}<nav aria-label="راهنمای برنامه" className="account-help-links"><HelpLink section="tutorial">آموزش برنامه</HelpLink><HelpLink section="about">درباره ما و قوانین</HelpLink></nav>
        </section>
      </main>
    );
  return (
    <main className="account-page" dir="rtl">
      <section
        className={"account-card stage-" + step}
        aria-labelledby="account-title"
      >
        <OnboardingHeader stage={step} guestMenu={destination === "account" && step === "phone"} />
        <h1 id="account-title">{titles[step]}</h1>
        <p className="account-intro">
          {step === "phone"
            ? "برای ادامه، شماره موبایل خود را وارد کنید"
            : step === "code"
              ? "کد ۶ رقمی ارسال شده به شماره"
              : "لطفاً نام کاربری و تصویر پروفایل خود را وارد کنید"}
        </p>
        {step === "code" && (
          <button
            className="account-number"
            type="button"
            disabled={busy}
            title="تغییر شماره موبایل"
            onClick={() => {
              setStep("phone");
              setError("");
            }}
          >
            <bdi>{number}</bdi>
          </button>
        )}
        <form onSubmit={submit}>
          {step === "phone" && (
            <label className="phone-field">
              <span>شماره موبایل</span>
              <span className="phone-row" dir="ltr">
                <span className="prefix">
                  <select aria-label="پیش‌شماره کشور" defaultValue="+98">
                    <option value="+98">+98</option>
                  </select>
                  <span aria-hidden="true">⌄</span>
                </span>
                <input
                  aria-label="شمارهٔ موبایل"
                  type="tel"
                  autoComplete="tel-national"
                  dir="ltr"
                  placeholder="912 345 6789"
                  value={phone}
                  maxLength={24}
                  required
                  onChange={(e) => setPhone(e.target.value)}
                />
              </span>
            </label>
          )}
          {step === "code" && (
            <section className="code-box">
              <p>کد تأیید را وارد کنید</p>
              <OtpField value={code} onChange={setCode} />
              <small>
                {wait > 0 ? (
                  <>
                    ارسال مجدد کد تا{" "}
                    <bdi>
                      {String(Math.floor(wait / 60)).padStart(2, "0")}:
                      {String(wait % 60).padStart(2, "0")}
                    </bdi>
                  </>
                ) : (
                  "امکان ارسال مجدد کد فراهم است"
                )}
              </small>
            </section>
          )}
          {step === "profile" && (
            <>
              <PhotoField
                value={avatar}
                disabled={busy}
                onPick={(file) =>
                  void run(async () => {
                    try {
                      if (file.size > 16 * 1024 * 1024) throw new Error();
                      setAvatar(await thumbnail(file));
                      setChangedPhoto(true);
                    } catch {
                      throw new Error(
                        "یک تصویر معتبر با حجم کمتر از ۱۶ مگابایت انتخاب کنید.",
                      );
                    }
                  })
                }
              />
              <fieldset className="name-field">
                <legend>نام کاربری</legend>
                <label>
                  <span aria-hidden="true" />
                  <input
                    aria-label="نام کاربری"
                    placeholder="نام کاربری خود را وارد کنید"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    autoComplete="nickname"
                    required
                  />
                </label>
              </fieldset>
              <BirthField value={birth} onChange={setBirth} />
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="account-action" disabled={busy}>
            {busy
              ? "لطفاً صبر کنید…"
              : step === "phone"
                ? "ارسال کد تأیید"
                : step === "code"
                  ? "تأیید و ادامه"
                  : "تکمیل و شروع"}
            <span aria-hidden="true">→</span>
          </button>
        </form>
        {step === "phone" && (
          <p className="account-foot">
            با ورود یا ثبت‌نام در وینکست، شما با <HelpLink section="about">شرایط استفاده و سیاست حریم خصوصی</HelpLink> موافقت می‌کنید.
            <br /><HelpLink section="tutorial">آموزش برنامه</HelpLink>
          </p>
        )}
        {step === "code" && (
          <div className="account-foot">
            کدی دریافت نکردید؟
            <br />
            <button
              disabled={busy || wait > 0}
              onClick={() => void run(sendCode)}
            >
              ارسال مجدد
            </button>
          </div>
        )}
        {step === "phone" && guestPlanner}
        {step === "profile" && (
          <a className="account-skip" href={afterLogin}>
            بعداً انجام می‌دهم
          </a>
        )}
      </section>
    </main>
  );
}
