import { useState } from "react";
import { Icon } from "../components/Icon";
import { TimerSheet } from "../components/sheets/TimerSheet";
import { focusDays } from "../lib/solo";
import { useSolo } from "../lib/useSolo";
import { DayStrip } from "./DayStrip";
import { GrowthCard } from "./GrowthCard";
import { useHub } from "./context";
import { fa } from "./model";
import { HubLink, Panel } from "./ui";

const lessons = [
  ["توجه به تنفس", "دم و بازدم طبیعی خود را دنبال کن. هر بار که حواست پرت شد، به نفس بعدی برگرد."],
  ["شمردن نفس‌ها", "هر بازدم را تا پنج بشمار و دوباره از یک شروع کن."],
  ["شنیدن یک صدا", "به یک صدای محیط گوش بده. وقتی صدا تمام شد، توجهت را به یک نفس برگردان."],
  ["مکث پیش از شروع", "پیش از شروع یک کار ساده، چند نفس طبیعی را دنبال کن. بعد همان کار را به‌آرامی شروع کن."],
  ["توجه به تماس", "تماس پاها با زمین یا دست‌ها با میز را حس کن. با هر بازدم دوباره به همان نقطه توجه کن."],
  ["بازگشت به تمرکز", "وقتی فکری توجهت را برد، فقط متوجهش شو و به نفس بعدی برگرد."],
  ["مرور هفتهٔ اول", "از تمرین‌های این هفته یکی را انتخاب کن و دوباره انجام بده. ببین بازگشت به کدام تمرین برایت آسان‌تر بود."],
  ["انتخاب یک کار", "یک کار کوچک و مشخص انتخاب کن. تا پایان زمان تمرین، فقط همان را انجام بده."],
  ["خواندن یک بند", "یک بند کوتاه بخوان و مفهومش را در یک جمله برای خودت بازگو کن."],
  ["تماشای دقیق", "یک شیء نزدیک را انتخاب کن و به نوبت به رنگ، شکل و بافت آن توجه کن."],
  ["یک خط نوشتن", "یک فکر را در یک جمله بنویس. تا پایان تمرین روی کامل‌تر کردن همان جمله بمان."],
  ["کم کردن حواس‌پرتی", "یک عامل حواس‌پرتی را کنار بگذار و یک کار نیمه‌تمام کوتاه را ادامه بده."],
  ["گوش دادن پیوسته", "یک قطعهٔ کوتاه صوتی گوش بده و تا پایان تمرین فقط مسیر یک صدا را دنبال کن."],
  ["مرور هفتهٔ دوم", "یکی از کارهای هفته را دوباره انجام بده و به یاد بیاور چه چیزی به ماندن روی آن کمک کرد."],
  ["انتخاب یک عادت", "از میان تمرین‌های قبلی، کاری را انتخاب کن که بتوانی هر روز تکرارش کنی. همین حالا یک بار انجامش بده."],
  ["تعیین نشانهٔ شروع", "یک اتفاق روزمره مثل گذاشتن لیوان روی میز را نشانهٔ شروع قرار بده و بلافاصله تمرین کوتاهت را انجام بده."],
  ["آماده‌کردن محیط", "وسایل تمرینت را در یک جای مشخص بگذار و همان‌جا تمرین امروز را شروع کن."],
  ["کوچک‌ترین قدم", "ساده‌ترین شکل عادتت را انجام بده. خواندن یک جمله یا نوشتن یک خط می‌تواند قدم امروزت باشد."],
  ["شروع دوباره", "یک بار از نو شروع کردن را تمرین کن. لحظه‌ای مکث کن و به همان کار برگرد."],
  ["قرار فردا", "عادتت را امروز انجام بده و مکان و زمان تکرارش در روز بعد را برای خودت مشخص کن."],
  ["مرور دوره", "تمرین دلخواهت را تکرار کن. در سابقهٔ رشد مرور کن چه روزهایی تمرین کردی و کدام عادت را می‌خواهی ادامه بدهی."],
];

export function FocusDay() {
  const { route } = useHub();
  const activity = route.section === "calm" ? "calm" : "mind";
  const solo = useSolo(activity);
  const day = Math.min(route.day, focusDays);
  const [title, instruction] = lessons[day - 1];
  const [timer, setTimer] = useState(false);
  const active = solo.journal.active;
  const otherSession = active && active.courseDay !== day;
  const completed = solo.journal.history.some(s => s.courseDay === day);
  return <div className="ph-scenic ph-course"><section className="ph-scenic-shell">
    <header className="ph-day-head with-growth">
      <GrowthCard activity={activity} />
      <div className="ph-day-heading"><small>تمرین پیشنهادی</small><h2>۲۱ روز تمرکز ذهن</h2><p>{activity === "calm" ? "آرامش درونی" : "رشد ذهنی"}</p></div>
    </header>
    <div className="ph-day-meta"><span><Icon name="calendar-check" />برنامهٔ ۲۱ روزه</span><span><Icon name="growth" />هفتهٔ {fa(Math.ceil(day / 7))}</span></div>
    <DayStrip days={focusDays} />
    <section className="ph-glass ph-focus-lesson"><h3 className="ph-lesson-title"><Icon name="play" />تمرین روز {fa(day)}</h3>
      <h4>{title}</h4><p>{instruction}</p>
      {completed && <p className="ph-complete"><Icon name="check" />تمرین این روز ثبت شده است.</p>}
      {otherSession ? <p>یک تمرین در جریان است. {active.courseDay
        ? <HubLink to={{...route, screen:"day", day:active.courseDay}}>بازگشت به تمرین روز {fa(active.courseDay)}</HubLink>
        : <a href={"?view=" + activity}>بازگشت به تمرین آزاد</a>}</p>
        : <button className="ph-course-start" onClick={() => setTimer(true)} disabled={!solo.ready}><Icon name="play" />{active ? "ادامهٔ تمرین" : "شروع تمرین روز"}</button>}
      {solo.failed && <p role="alert">خواندن تمرین ممکن نشد. <button onClick={() => void solo.sync()}>تلاش دوباره</button></p>}
    </section>
    <div className="ph-day-promo"><h3>با قدرت ادامه بده!</h3>{day < focusDays &&
      <HubLink to={{...route, screen:"day", day:day + 1}}>مشاهدهٔ روز بعد <Icon name="double-right" /></HubLink>}</div>
    {timer && <Panel title={"تمرین روز " + fa(day)} close={() => setTimer(false)}>
      <TimerSheet ctx={{ solo, view:activity }} courseDay={day} close={() => setTimer(false)} />
    </Panel>}
  </section></div>;
}

