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
  return <div className="person-related">
    <section className="person-panel"><h2><Icon name="growth"/>{t("ماشین حساب","Calculator")}</h2>
      <div className="person-pair"><label>{t("تعداد شرکت‌کنندگان","Participants")}<input type="number" min="0" inputMode="numeric"/></label>
        <label>{t("مقدار روز چالش","Challenge days")}<input type="number" min="1" inputMode="numeric"/></label></div>
      <button type="button" className="person-action" disabled><Icon name="people"/>{t("محاسبه میزان درآمد","Calculate revenue")}</button>
      <p className="person-note">{t("محاسبه پس از تعیین تعرفهٔ درآمد فعال می‌شود.","Calculation will be available when revenue rates are defined.")}</p>
    </section>
    <section className="person-panel"><h2><Icon name="crown"/>{t("افتخارات","Honors")}</h2>
      <div className="developer-levels">{[500,1000,3000].map(n => <span key={n}><Icon name="lock"/><strong>{n.toLocaleString(en ? "en" : "fa")}</strong>{t("شرکت‌کننده","participants")}</span>)}</div>
    </section>
    <section className="person-panel"><h2><Icon name="user"/>{t("نام صاحب حساب","Account holder")}</h2>
      <div className="person-pair"><input aria-label={t("نام صاحب حساب","Account holder")} disabled/><input aria-label={t("شماره شبا","IBAN")} placeholder="IR" dir="ltr" disabled/></div>
      <button type="button" className="person-action" disabled><Icon name="pencil"/>{t("تغییر شماره شبا","Change IBAN")}</button>
      <p className="person-note">{t("ثبت شبا در حساب احرازشده انجام می‌شود.","Bank details require a verified account.")}</p>
    </section>
  </div>;
}
