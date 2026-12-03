import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { faNumber, faTime } from "../../lib/preview";
import type { Ctx } from "../../types";

const DURATIONS = [1, 5, 10];
const reducedMotion =
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function TimerSheet({ ctx }: { ctx: Ctx }) {
  const { stats, save } = ctx;
  const [duration, setDuration] = useState(5);
  const [phase, setPhase] = useState<"setup" | "running" | "done">("setup");
  const [remaining, setRemaining] = useState(0);
  const [paused, setPaused] = useState(false);
  const endsAt = useRef(0);

  useEffect(() => {
    if (phase !== "running" || paused) return;
    const id = window.setInterval(() => {
      const left = Math.max(0, endsAt.current - performance.now());
      setRemaining(left);
      if (left === 0) {
        window.clearInterval(id);
        setPhase("done");
        save("meditationMinutes", stats.added + duration);
      }
    }, 160);
    return () => window.clearInterval(id);
  }, [phase, paused, duration, save, stats.added]);

  function start() {
    endsAt.current = performance.now() + duration * 60000;
    setRemaining(duration * 60000);
    setPaused(false);
    setPhase("running");
  }

  function togglePause() {
    if (paused) {
      endsAt.current = performance.now() + remaining;
      setPaused(false);
    } else {
      setPaused(true);
    }
  }

  if (phase === "setup") {
    return (
      <div className="timer-setup">
        <p>زمان تمرین را انتخاب کنید.</p>
        <div className="duration-options" role="group" aria-label="مدت تمرین">
          {DURATIONS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              aria-pressed={minutes === duration}
              onClick={() => setDuration(minutes)}
            >
              {faNumber.format(minutes)} دقیقه
            </button>
          ))}
        </div>
        <button className="primary-button" type="button" onClick={start}>
          شروع تمرین
        </button>
      </div>
    );
  }

  if (phase === "done") {
    return (
      <>
        <p>{faNumber.format(duration)} دقیقه به زمان مدیتیشن امروز اضافه شد.</p>
        <form method="dialog">
          <button type="submit" className="primary-button">
            بازگشت به آرامش درونی
          </button>
        </form>
      </>
    );
  }

  const seconds = Math.ceil(remaining / 1000);
  const elapsed = (duration * 60 - remaining / 1000) % 10;
  const expansion = elapsed < 4 ? elapsed / 4 : (10 - elapsed) / 6;

  return (
    <div className="timer-active">
      <div
        className="breath-orb"
        aria-hidden="true"
        style={reducedMotion ? undefined : { transform: `scale(${1 + expansion * 0.09})` }}
      >
        <Icon name="lotus" />
      </div>
      <bdi dir="ltr" className="timer-time" role="timer">
        {faTime.format(Math.floor(seconds / 60))}:{faTime.format(seconds % 60)}
      </bdi>
      <p className="breath-label">{paused ? "تمرین متوقف است" : elapsed < 4 ? "دم آرام" : "بازدم آرام"}</p>
      <div className="timer-buttons">
        <button className="primary-button" type="button" onClick={togglePause}>
          {paused ? "ادامه" : "مکث"}
        </button>
        <button className="secondary-button" type="button" onClick={() => setPhase("setup")}>
          از نو
        </button>
      </div>
    </div>
  );
}
