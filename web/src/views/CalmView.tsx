import type { CSSProperties } from "react";
import { Icon } from "../components/Icon";
import { DAILY_GOAL, LEVEL_TARGET, WEEK_DAYS, faNumber } from "../lib/preview";
import meditation from "../assets/meditation-orb.webp";
import forest from "../assets/forest-lake.webp";
import type { ViewProps } from "../types";

type CalmProps = ViewProps & { playing: boolean; onToggleSound: () => void };

export function CalmView({ ctx, playing, onToggleSound }: CalmProps) {
  const { stats, openSheet } = ctx;
  const saturdayDone = Boolean(stats.added);

  return (
    <div className="calm-view">
      <section className="calm-hero" aria-labelledby="calm-title">
        <div className="calm-intro">
          <h1 id="calm-title"><Icon name="lotus" /> آرامش درونی</h1>
          <p>مدیتیشن کنید. نفس بکشید. رها کنید.</p>
          <blockquote>
            <span className="quote-open" aria-hidden="true">”</span>
            <p>هر نفس، شروعی دوباره است.</p>
            <span className="quote-close" aria-hidden="true">“</span>
          </blockquote>
        </div>
        <div
          className="course-ring"
          role="progressbar"
          aria-label="پیشرفت دوره"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={stats.course}
          style={{ "--percent": stats.course } as CSSProperties}
        >
          <span className="ring-dust" aria-hidden="true" />
          <span className="ring-tip" aria-hidden="true" />
          <div className="ring-image">
            <img src={meditation} alt="" width={560} height={560} fetchPriority="high" />
            <div className="ring-copy" aria-hidden="true">
              <strong>{faNumber.format(stats.course)}٪</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="metric-strip" aria-label="آمار مدیتیشن">
        <div className="metric goal-metric">
          <span className="metric-icon">
            <Icon name="target" />
          </span>
          <span className="metric-label">هدف امروز</span>
          <strong>{faNumber.format(Math.max(0, DAILY_GOAL - stats.minutes))}</strong>
          <small>دقیقه مانده</small>
          <progress
            className="micro-progress"
            max={DAILY_GOAL}
            value={Math.min(DAILY_GOAL, stats.minutes)}
            aria-label="پیشرفت هدف امروز"
          />
        </div>
        <div className="metric level-metric">
          <span className="metric-icon">
            <Icon name="lotus" />
          </span>
          <span className="metric-label">سطح</span>
          <strong>{faNumber.format(stats.level)}</strong>
          <small>
            <bdi dir="ltr">{stats.xp} / {LEVEL_TARGET} XP</bdi>
          </small>
          <progress
            className="micro-progress"
            max={LEVEL_TARGET}
            value={stats.xp}
            aria-label="امتیاز تا سطح بعد"
          />
        </div>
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

      <div className="meditation-action">
        <button
          className="primary-button calm-start"
          type="button"
          aria-haspopup="dialog"
          onClick={() => openSheet("timer")}
        >
          <span>شروع مدیتیشن</span>
          <Icon name="lotus-bloom" />
        </button>
      </div>

      <section className="sound-card" dir="ltr" aria-label="موسیقی آرامش‌بخش">
        <span className="sound-icon">
          <Icon name="headphones" />
        </span>
        <div className="sound-copy">
          <strong dir="rtl">موسیقی آرامش‌بخش</strong>
          <span lang="en">
            Forest Rain <i aria-hidden="true">·</i> 432 Hz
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
            const done = index > 0 || saturdayDone;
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
        <img src={forest} alt="" width={1100} height={733} loading="lazy" />
        <div className="focus-copy">
          <span className="premium-badge" dir="ltr" lang="en">
            <Icon name="crown" /> Premium
          </span>
          <h2 id="focus-title">۲۱ روز تمرکز ذهن</h2>
          <p>عادت‌های ذهنی برای یادگیری سریع‌تر<br />و رشد&nbsp;پایدار.</p>
          <button
            className="tertiary-button"
            type="button"
            aria-label="Vito، مشاهده برنامه ویتو"
            aria-haspopup="dialog"
            dir="ltr"
            onClick={() => openSheet("focus")}
          >
            <span lang="en">Vito</span>
            <Icon name="double-right" />
          </button>
        </div>
      </section>
    </div>
  );
}
