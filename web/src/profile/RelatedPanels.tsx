import { useState } from "react";
import { Icon } from "../components/Icon";

export function SupportPreview({ en }: { en: boolean }) {
  const [suggestion, setSuggestion] = useState("");
  const [issue, setIssue] = useState("");
  const t = (fa: string, english: string) => en ? english : fa;
  return <div className="person-related">
    <div className="support-columns">
      <section className="person-panel"><h2><Icon name="info"/>{t("پیشنهادات","Suggestions")}</h2>
        <p className="support-hint">{t("نظر و ایده‌تان را با ما در میان بگذارید.", "Tell us what you think.")}</p>
        <label className="support-message">{t("متن پیشنهاد", "Suggestion")}<textarea maxLength={500} value={suggestion} onChange={e => setSuggestion(e.target.value)}/></label>
        <small dir="ltr">{suggestion.length}/500</small><button type="button" className="person-action" disabled><Icon name="send"/>{t("ارسال پیشنهاد","Send suggestion")}</button>
      </section>
      <section className="person-panel"><h2><Icon name="headphones"/>{t("گزارش مشکل","Report an issue")}</h2>
        <p className="support-hint">{t("برای پیگیری، موضوع و جزئیات را بنویسید.", "Choose a topic and describe the issue.")}</p>
        <label>{t("موضوع مشکل","Topic")}<select defaultValue=""><option value="">{t("انتخاب موضوع","Choose a topic")}</option><option>{t("حساب کاربری","Account")}</option><option>{t("مشکل فنی","Technical issue")}</option><option>{t("سایر","Other")}</option></select></label>
        <label className="support-message">{t("توضیحات مشکل","Details")}<textarea maxLength={500} value={issue} onChange={e => setIssue(e.target.value)}/></label>
        <small dir="ltr">{issue.length}/500</small><button type="button" className="person-action" disabled><Icon name="send"/>{t("ارسال گزارش","Send report")}</button>
      </section>
    </div>
    <p className="person-note">{t("در پیش‌نمایش، متن فقط تا بستن پنجره می‌ماند. ارسال به اتصال پشتیبانی نیاز دارد.","Preview text is kept until this panel closes. Sending requires the support service.")}</p>
  </div>;
}
export function DevelopersPreview({ en }: { en: boolean }) {
  const t = (fa: string, english: string) => en ? english : fa;
  const levels = [
    { count: 500, label: t("آغاز مسیر", "First steps") },
    { count: 1000, label: t("موفقیت چشمگیر", "Breakthrough") },
    { count: 3000, label: t("افتخار بزرگ", "Great honor") },
  ];
  return <div className="developer-page">
    <section className="developer-panel dev-calc">
      <h2><Icon name="calculator"/>{t("ماشین حساب","Calculator")}</h2>
      <label className="dev-calc-row">
        <span>{t("مبلغ درآمد درخواستی","Requested income")}</span>
        <span className="dev-field"><input aria-label={t("تعداد شرکت‌کنندگان","Participants")} type="number" min="0" inputMode="numeric" placeholder={t("تعداد شرکت‌کنندگان","Participants")}/><Icon name="people"/></span>
      </label>
      <label className="dev-calc-row"><span>{t("مقدار روز چالش","Challenge days")}</span>
        <span className="dev-field"><input type="number" min="1" inputMode="numeric" placeholder={t("مقدار روز چالش","Challenge days")}/><Icon name="calendar-check"/></span>
      </label>
      <button type="button" className="dev-action dev-calculate" disabled aria-describedby="dev-rate-note">
        <Icon name="double-right"/><span>{t("محاسبه میزان درآمد","Calculate revenue")}</span><Icon name="people"/>
      </button>
      <p className="sr-only" id="dev-rate-note">{t("محاسبه پس از تعیین تعرفهٔ درآمد فعال می‌شود.","Calculation will be available when revenue rates are defined.")}</p>
    </section>
    <section className="developer-panel dev-honors">
      <h2><Icon name="trophy"/>{t("افتخارات","Honors")}</h2>
      <p>{t("با افزایش تعداد شرکت‌کنندگان در چالش، قفل‌های زیر باز می‌شوند.","These honors unlock as more participants join your challenge.")}</p>
      <ul>{levels.map(level => <li key={level.count}>
        <span className="dev-lock" aria-label={t("قفل","Locked")} role="img"/>
        <strong>{level.count.toLocaleString(en ? "en" : "fa")}</strong>
        <span>{t("شرکت‌کننده","participants")}</span>
        <div className="dev-rank"><Icon name="star"/><span>{level.label}</span></div>
      </li>)}</ul>
    </section>
    <section className="developer-panel dev-bank" aria-label={t("اطلاعات بانکی","Bank details")}>
      <label><span><Icon name="user"/>{t("نام صاحب حساب","Account holder")}</span>
        <span className="dev-field"><input disabled placeholder={t("مثال: علی محمدی","e.g. Alex Smith")}/></span>
      </label>
      <label><span><Icon name="bank-card"/><b lang="en">IR</b></span>
        <span className="dev-field"><input disabled aria-label={t("شماره شبا","IBAN")} placeholder={t("مثال: ۱۲۳۴۵۶۷۸۹۰","e.g. 1234567890")}/></span>
      </label>
      <button type="button" className="dev-action dev-iban" disabled aria-describedby="dev-bank-note">
        <Icon name="exchange"/>{t("تغییر شماره شبا","Change IBAN")}</button>
      <p className="sr-only" id="dev-bank-note">{t("ثبت شبا در حساب احرازشده انجام می‌شود.","Bank details require a verified account.")}</p>
    </section>
  </div>;
}
