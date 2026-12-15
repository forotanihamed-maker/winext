import { useRef } from "react";
import { faNumber } from "../lib/preview";
import { mmss, phaseAt, shuttles, STAGES } from "./yoyo";
import { useYoyo } from "./useYoyo";
import runner from "../assets/running/yoyo-runner.webp";
import "./yoyo.css";

const reasons = { stopped: "پایان به انتخاب شما", missed: "پایان پس از دو رفت‌وبرگشت تأییدنشده",
  complete: "پایان برنامهٔ هفت‌مرحله‌ای", interrupted: "قطع آزمون با خروج یا وقفهٔ دستگاه" };

export function YoyoPanel() {
  const { snapshot, now, own, silent, error, start, stop, confirm, retry } = useYoyo();
  const help = useRef<HTMLDialogElement>(null);
  const active = snapshot?.active, result = snapshot?.last;
  const phase = active && phaseAt(active, now);
  const stage = active ? shuttles[active.index].stage : result?.stage ?? 1;
  const completed = active?.completed ?? result?.completed ?? 0;
  const elapsed = active ? now - active.startedAt : result?.durationMs ?? 0;
  const canConfirm = own && phase?.phase === "recover" && !active?.confirmed && phase.remaining > 0;
  const cue = phase?.phase === "out" ? "برو" : phase?.phase === "back" ? "برگرد" : "بازیابی";
  return <section className="yoyo-panel" aria-label="آزمون یویو">
    <header className="yoyo-heading" dir="ltr">
      <div><h2 lang="en"><em>YO-YO</em> TEST <svg className="yoyo-pulse" aria-hidden="true" viewBox="0 0 56 24"><path d="M1 14h10l3-6 4 12 4-18 4 19 4-12 3 5h20"/></svg></h2><p dir="rtl">آزمون استقامت و توان بازیابی</p></div>
      <img src={runner} width="113" height="94" alt="" />
    </header>
    <div className="yoyo-dial">
      <div className="yoyo-dial-content">
        <span className="yoyo-glyph yoyo-dial-icons" aria-hidden="true"/>
        <span role="timer" aria-label="زمان آزمون یویو" dir="ltr">{mmss(elapsed)}</span>
        {!active ? <button className="yoyo-launch" disabled={!snapshot} onClick={() => help.current?.showModal()}>شروع آزمون</button>
          : <span className="yoyo-cue"><b aria-live="polite">{cue}</b> {faNumber.format(Math.ceil((phase?.remaining ?? 0) / 1000))}</span>}
      </div>
    </div>
    <dl className="yoyo-stats" dir="ltr">
      <div><dt><i className="yoyo-glyph" aria-hidden="true"/><span>زمان سپری‌شده</span></dt><dd>{mmss(elapsed).replace(/^0(?=\d:)/, "")}</dd></div>
      <div><dt><i className="yoyo-glyph" aria-hidden="true"/><span>سطح فعلی</span></dt><dd lang="en">Level {stage}</dd></div>
      <div><dt><i className="yoyo-glyph" aria-hidden="true"/><span>رفت‌وبرگشت</span></dt><dd data-yoyo-count>{completed}</dd></div>
    </dl>
    <div className="yoyo-steps" dir="ltr" aria-hidden="true">{Array.from({ length: STAGES }, (_, i) =>
      <i key={i} data-reached={i < stage || undefined} />)}</div>
    <p className="yoyo-stage">مرحلهٔ {faNumber.format(stage)} از {faNumber.format(STAGES)}</p>
    {active && <div className="yoyo-actions" aria-live="polite">
      {own ? <>
        <button type="button" className="yoyo-confirm" disabled={!canConfirm} onClick={() => void confirm()}>
          {active.confirmed ? "رفت‌وبرگشت ثبت شد" : "تأیید رسیدن به خط"}</button>
        {active.misses > 0 && <small>یک رفت‌وبرگشت تأیید نشده است.</small>}
        {silent && <small>صدای بوق در دسترس نیست. نشانه‌های روی صفحه را دنبال کنید.</small>}
      </> : <p>آزمون در پنجرهٔ دیگری در حال اجراست.</p>}
    </div>}
    <button className="yoyo-stop" disabled={!active || !own} onClick={() => void stop()} aria-label="پایان آزمون"><span aria-hidden="true"/> STOP</button>
    {!active && result && <p className="yoyo-result" role="status">{reasons[result.reason]} · {faNumber.format(result.completed)} رفت‌وبرگشت · {faNumber.format(result.completed * 40)} متر</p>}
    {error && <p role="alert">{error} <button onClick={() => void retry()}>تلاش دوباره</button></p>}
    <dialog ref={help} className="yoyo-dialog" aria-labelledby="yoyo-how">
      <h2 id="yoyo-how">راهنمای آزمون یویو</h2>
      <p>دو خط را با فاصلهٔ ۲۰ متر مشخص کنید. با بوق اول بدوید، با بوق دوم برگردید و با بوق سوم به خط شروع برسید.</p>
      <p>در ۱۰ ثانیهٔ بازیابی، پنج متر بروید و برگردید و دکمهٔ «تأیید رسیدن به خط» را بزنید. هر رفت‌وبرگشت کامل ۴۰ متر است. با دو نوبت تأییدنشده آزمون پایان می‌یابد.</p>
      <p>این آزمون هفت مرحله دارد. صفحه را باز نگه دارید. سطح و نتیجهٔ آن فقط روی همین دستگاه ثبت می‌شود و به امتیاز حساب اضافه نمی‌شود.</p>
      <div><button onClick={() => { help.current?.close(); void start(); }}>شروع با بوق</button><button onClick={() => help.current?.close()}>بازگشت</button></div>
    </dialog>
  </section>;
}
