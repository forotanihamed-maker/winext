import type { CSSProperties } from "react";
import { Icon } from "../components/Icon";
import { WEEK_DAYS, faNumber } from "../lib/preview";
import meditation from "../assets/meditation-orb.webp";
import { dailyGoal, nextFocusDay, summarize } from "../lib/solo";
import { hubUrl } from "../progress/navigation";
import sprout from "../assets/mind-sprout.webp";
import mindOrb from "../assets/mind-orb.webp";
import mindLake from "../assets/mind-lake.webp";
import forest from "../assets/forest-lake.webp";
import type { ViewProps } from "../types";

type CalmProps = ViewProps & { playing: boolean; onToggleSound: () => void };

export function CalmView({ ctx, playing, onToggleSound }: CalmProps) {
  const { solo, openSheet } = ctx;
  const mind = ctx.view === "mind";
  const stats = summarize(solo.journal, solo.today ?? new Date(0));

  return (
    <div className="calm-view">
      <section className="calm-hero" aria-labelledby="calm-title">
        <div className="calm-intro">
          <h1 id="calm-title"><Icon name={mind ? "growth" : "lotus"} /> {mind ? "رشد ذهنی" : "آرامش درونی"}</h1>
          <p>{mind ? "فقط شروع به رشد کردن کن" : "مدیتیشن کنید. نفس بکشید. رها کنید."}</p>
          <blockquote>
            <span className="quote-open" aria-hidden="true">”</span>
            <p>{mind ? "ذهنی که رشد کند، تمام زندگی را تغییر می‌دهد." : "هر نفس، شروعی دوباره است."}</p>
            <span className="quote-close" aria-hidden="true">“</span>
          </blockquote>
        </div>
        <div
          className="course-ring"
          role="progressbar"
          aria-label="پیشرفت هدف امروز"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={stats.percent}
          style={{ "--percent": stats.percent } as CSSProperties}
        >
          <span className="ring-dust" aria-hidden="true" />
          <span className="ring-tip" aria-hidden="true" />
          <div className="ring-image">
            <img src={mind ? mindOrb : meditation} alt="" width={560} height={560} fetchPriority="high" />
            <div className="ring-copy" aria-hidden="true">
              <strong lang="en" dir="ltr">{stats.percent}%</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="metric-strip" aria-label="آمار تمرین">
        <div className="metric goal-metric">
          <span className="metric-icon">
            <Icon name="target" />
          </span>
          <span className="metric-label">هدف امروز</span>
          <strong>{faNumber.format(Math.max(0, dailyGoal - stats.minutes))}</strong>
          <small>دقیقه مانده</small>
          <progress
            className="micro-progress"
            max={dailyGoal}
            value={Math.min(dailyGoal, stats.minutes)}
            aria-label="پیشرفت هدف امروز"
          />
        </div>
        <button type="button" className="metric level-metric session-history" aria-haspopup="dialog" onClick={()=>openSheet("history")}>
          <span className="metric-icon"><Icon name="list" /></span>
          <span className="metric-label">سابقهٔ تمرین</span>
          <strong>{faNumber.format(solo.journal.history.length)}</strong>
          <small>جلسهٔ کامل</small>
        </button>
        <div className="metric streak-metric">
          <span className="metric-icon">
            <Icon name="flame" />
          </span>
          <span className="metric-label">تداوم</span>
          <strong>{faNumber.format(stats.streak)}</strong>
          <small>روز متوالی</small>
        </div>
        <div className="metric time-metric">
          <span className="metric-icon">
            <Icon name="clock" />
          </span>
          <span className="metric-label">زمان امروز</span>
          <strong>{faNumber.format(stats.minutes)}</strong>
          <small>دقیقه</small>
        </div>
      </section>

      {solo.failed && <p role="alert">دریافت سابقهٔ دستگاه ممکن نشد. <button onClick={()=>void solo.sync()}>تلاش دوباره</button></p>}
      <div className="meditation-action">
        <button
          className="primary-button calm-start"
          type="button"
          aria-haspopup="dialog"
          onClick={() => openSheet("timer")}
        >
          <span>{solo.journal.active ? "بازگشت به تمرین" : mind ? "شروع رشد ذهنی" : "شروع مدیتیشن"}</span>
          {mind ? <><img className="mind-sprout" src={sprout} alt="" /><Icon name="right" className="mind-arrow" /></> : <Icon name="lotus-bloom" />}
        </button>
      </div>

      <section className="sound-card" dir="ltr" aria-label="موسیقی آرامش‌بخش">
        <span className="sound-icon">
          <Icon name="headphones" />
        </span>
        <div className="sound-copy">
          <strong dir="rtl">{mind ? "موسیقی تمرکز و یادگیری" : "موسیقی آرامش‌بخش"}</strong>
          <span lang="en">
            Forest Rain
          </span>
        </div>
        <span className="sound-wave" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <button
          className="icon-button sound-button"
          type="button"
          aria-label={playing ? "توقف صدای باران" : "پخش صدای باران"}
          aria-pressed={playing}
          onClick={onToggleSound}
        >
          <Icon name={playing ? "pause" : "play"} />
        </button>
      </section>

      <section className="attendance" aria-labelledby="attendance-title">
        <h2 id="attendance-title">حضور هفتگی</h2>
        <ol className="week" aria-label="تمرین در روزهای هفته">
          {WEEK_DAYS.map((day, index) => {
            const done = stats.week[index];
            return (
              <li
                key={day}
                aria-label={`${day}، ${done ? "تمرین انجام شده" : "تمرین ثبت نشده"}`}
              >
                <span>{day}</span>
                <span className={done ? "day-check" : "day-check empty"}>
                  <Icon name="check" />
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="focus-card" aria-labelledby="focus-title">
        <img src={mind ? mindLake : forest} alt="" width={mind ? 1536 : 1100} height={mind ? 511 : 733} loading="lazy" />
        <div className="focus-copy">
          <span className="premium-badge" dir="ltr" lang="en">
            <Icon name="crown" /> Premium
          </span>
          <h2 id="focus-title">۲۱ روز تمرکز ذهن</h2>
          <p>عادت‌های ذهنی برای یادگیری سریع‌تر<br />و رشد&nbsp;پایدار.</p>
          <a
            className="tertiary-button"
            aria-label="START، ورود به روز تمرین برنامهٔ ۲۱ روز تمرکز ذهن"
            dir="ltr"
            {...ctx.link(hubUrl({ screen: "day", item: "focus", day: nextFocusDay(solo.journal), section: mind ? "mind" : "calm" }))}
          >
            <span lang="en">START</span>
            <Icon name="double-right" />
          </a>
        </div>
      </section>
    </div>
  );
}
