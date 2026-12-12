import { Icon } from "../components/Icon";
import scales from "../assets/help/scales.webp";

const sections = [
  ["درباره ما", "WINEXT یک پلتفرم هوشمند برای افرادی است که به دنبال رشد فردی، افزایش بهره‌وری و ساختن نسخه‌ای بهتر از خود هستند.",
    "ما در وینکست باور داریم که با نظم، یادگیری مستمر و استفاده از ابزارهای درست می‌توان به سطح بالاتری از زندگی رسید. هدف ما همراهی با شما در مسیر پیشرفت و تبدیل چالش‌ها به موفقیت است."],
  ["اهداف", "تمام دغدغه و هدف ما از ساخت این اپلیکیشن، توسعه مهارت و افزایش سطح نظم شخصی کاربران است و از پیشنهادات مفید در جهت بهبود کیفیت اپلیکیشن وینکست استقبال می‌کنیم."],
  ["حریم خصوصی", "ما متعهد هستیم که اطلاعات شخصی شما را با بالاترین استانداردهای امنیتی محافظت کنیم. هیچ‌گونه اطلاعات حساس شما بدون اجازه و تنها برای بهبود تجربه کاربری، مورد استفاده قرار نخواهد گرفت."],
  ["حفظ حقوق و مالکیت اپلیکیشن", "تمامی محتوا، نام تجاری، لوگو و سایر دارایی‌های معنوی WINEXT متعلق به این اپلیکیشن است و هرگونه کپی‌برداری، بازتولید یا استفاده غیرمجاز از آن پیگرد قانونی خواهد داشت."],
] as const;

export function About({ close }: { close: () => void }) {
  return <article className="help-about">
    <header className="help-about-head">
      <button className="help-back" type="button" aria-label="بازگشت" onClick={close}><Icon name="left" /></button>
      <img src={scales} alt="" width="188" height="170" />
      <h1 id="help-title" tabIndex={-1}>درباره ما و قوانین</h1>
    </header>
    {sections.map(([title, ...paragraphs], index) => <section className="help-about-card" key={title}>
      <h2><span aria-hidden="true" className="help-about-symbol" style={{ backgroundPositionX: (index * 100 / 3) + "%" }} />{title}</h2>
      {paragraphs.map(p => <p key={p}>{p}</p>)}
    </section>)}
    <footer className="help-about-footer"><span aria-hidden="true">ⓘ</span><p>🚀 <bdi>WINEXT</bdi><i aria-hidden="true"> | </i><strong>با هم برای نسخه بهتر</strong></p></footer>
    <small className="help-version">نسخه <bdi dir="ltr">۱.۱.۱</bdi></small>
  </article>;
}
