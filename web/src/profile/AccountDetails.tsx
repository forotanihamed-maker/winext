import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Icon } from "../components/Icon";
import { captureProfile } from "./captureProfile";
import { thumbnail } from "../account/thumbnail";
import { Avatar } from "./ProfileLink";
import { samplePhone, saveSample, validateSample } from "./sample";
import type { Language, SampleAccount } from "./sample";

export function AccountDetails({ account }: { account: SampleAccount }) {
  const [base, setBase] = useState(account);
  const [draft, setDraft] = useState(account);
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);
  const [explain, setExplain] = useState<"phone" | "password" | null>(null);
  const [error, setError] = useState(false);
  const capturing = useRef(false);
  const changeId = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const en = draft.language === "en";
  const t = (fa: string, english: string) => en ? english : fa;
  useEffect(() => () => { changeId.current++; }, []);

  function change(field: keyof SampleAccount, value: string) {
    setDraft(current => ({ ...current, [field]: value }));
    setNotice("");
  }
  async function pick(file?: File) {
    if (!file) return;
    const id = ++changeId.current;
    setWorking(true);
    setError(false);
    try {
      if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) throw Error();
      const photo = await thumbnail(file);
      if (photo.length > 65536) throw Error();
      if (id === changeId.current) change("avatarJpeg", photo);
    } catch {
      if (id === changeId.current) {
        setError(true);
        setNotice(t("یک تصویر JPG، PNG یا WebP تا ۱۰ مگابایت انتخاب کنید.", "Choose a JPG, PNG or WebP up to 10 MB."));
      }
    } finally { if (id === changeId.current) setWorking(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (working) return;
    const invalid = validateSample(draft);
    if (invalid) {
      const field = { name: "displayName", country: "nationality", birth: "birthDate", email: "email" }[invalid];
      document.getElementById("person-" + field)?.focus();
      setError(true);
      setNotice(invalid === "birth" ? t("تاریخ شمسی معتبر تا امروز وارد کنید.", "Enter a valid Persian date up to today.") :
        invalid === "email" ? t("نشانی ایمیل معتبر وارد کنید.", "Enter a valid email address.") : t("این فیلد را کامل کنید.", "Complete this field."));
      return;
    }
    setWorking(true);
    try {
      const saved = await saveSample(base, draft);
      setBase(saved); setDraft(saved); setError(false);
      setNotice(t("تغییرات روی این دستگاه ذخیره شد.", "Changes saved on this device."));
    } catch (e) {
      setError(true);
      setNotice(e instanceof Error && e.message === "conflict" ? t("همین فیلد در تب دیگری تغییر کرده است. فرم را دوباره باز کنید.", "This field changed in another tab. Reopen the form.") :
        t("ذخیره انجام نشد. دسترسی مرورگر به حافظهٔ محلی را بررسی کنید.", "Could not save. Check local storage access."));
    } finally { setWorking(false); }
  }

  return <form className="person-form" onSubmit={save} noValidate dir={en ? "ltr" : "rtl"} lang={en ? "en" : "fa"}>
    <section className="person-panel identity-fields">
      <h2><Icon name="user"/>{t("تصویر پروفایل و زبان", "Profile picture and language")}</h2>
      <div className="identity-grid">
        <div className="person-photo-picker"><Avatar jpeg={draft.avatarJpeg} variant="picker"/>
          <input ref={fileInput} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={event => {
            const file = event.target.files?.[0]; event.target.value = ""; void pick(file);
          }}/>
          <button type="button" className="person-action" onClick={() => fileInput.current?.click()} disabled={working}><Icon name="picture"/>{t("تغییر تصویر", "Change photo")}</button>
        </div>
        <div className="name-locale">
          <label htmlFor="person-displayName">{t("نام کاربری", "Display name")}<input id="person-displayName" dir="auto" autoComplete="off" maxLength={80} required value={draft.displayName} onChange={e => change("displayName", e.target.value)}/></label>
          <label>{t("زبان پروفایل", "Profile language")}<select value={draft.language} onChange={e => change("language", e.target.value as Language)}><option value="fa">فارسی</option><option value="en">English</option></select></label>
        </div>
      </div>
    </section>
    <section className="person-panel contact-fields">
      <h2><Icon name="shield"/>{t("ذخیره حساب و ملیت", "Account and nationality")}</h2>
      <div className="person-contact-row">
        <Icon name="phone"/>
        <label>{t("شماره تلفن", "Phone number")}<input type="text" dir="ltr" readOnly value={samplePhone}/></label>
        <button type="button" className="person-action" aria-expanded={explain === "phone"} onClick={() => setExplain(explain === "phone" ? null : "phone")}>{t("تأیید تلفن", "Verify phone")}</button>
      </div>
      {explain === "phone" && <p className="person-inline-help">{t("این شماره نمونه است. تأیید شمارهٔ حساب از صفحهٔ ورود و با کد پیامک انجام می‌شود.", "This is a sample number. Verify your account number at sign-in by SMS.")}</p>}
      <div className="person-contact-row">
        <Icon name="mail"/>
        <label htmlFor="person-email">{t("ایمیل (اختیاری)", "Email (optional)")}<input id="person-email" type="email" autoComplete="off" dir="ltr" placeholder="name@example.com" maxLength={254} value={draft.email} onChange={e => change("email", e.target.value)}/></label>
        <button type="button" className="person-action" onClick={() => document.getElementById("person-email")?.focus()}>{draft.email ? t("ویرایش", "Edit") : t("افزودن", "Add")}</button>
      </div>
      <div className="person-contact-row">
        <Icon name="lock"/>
        <div className="private-password"><span>{t("رمز اصلی", "Account password")}</span><div className="person-fieldline"><span>{t("ویژهٔ حساب متصل", "Online account only")}</span></div></div>
        <button type="button" className="person-action" aria-expanded={explain === "password"} onClick={() => setExplain(explain === "password" ? null : "password")}>{t("تنظیم رمز", "Set password")}</button>
      </div>
      {explain === "password" && <p className="person-inline-help">{t("تعیین رمز برای حساب واقعی به ورود و تأیید تازهٔ شماره نیاز دارد. در نمونهٔ محلی رمز وارد نمی‌شود.", "Setting a real account password requires sign-in and a fresh phone verification. There is no password in the local sample.")}</p>}
      <div className="person-pair">
        <label htmlFor="person-nationality">{t("ملیت", "Nationality")}<input id="person-nationality" dir="auto" maxLength={64} required value={draft.nationality} onChange={e => change("nationality", e.target.value)}/></label>
        <label htmlFor="person-birthDate">{t("تاریخ تولد شمسی", "Birth date (Persian)")}<input id="person-birthDate" dir="ltr" maxLength={10} placeholder="۱۳۸۰/۰۱/۰۱" value={draft.birthDate} onChange={e => change("birthDate", e.target.value)}/></label>
      </div>
    </section>
    <div className="person-save-bar">
      <button className="person-save" disabled={working} type="submit">{t("ذخیره تغییرات", "Save changes")}</button>
      <button className="person-capture" type="button" aria-label={t("گرفتن تصویر صفحه", "Capture this page")} onClick={async e=>{
        const frame=e.currentTarget.closest<HTMLElement>(".person-frame");
        if(!frame || capturing.current)return;
        capturing.current=true;
        try {await captureProfile(frame);}
        catch {setError(true);setNotice(t("ذخیرهٔ تصویر انجام نشد. دوباره تلاش کنید.", "Could not save the image. Please try again."));}
        finally {capturing.current=false;}
      }}><Icon name="camera"/></button>
    </div>
    {notice && <p className="person-status" role={error ? "alert" : "status"}>{notice}</p>}
  </form>;
}
