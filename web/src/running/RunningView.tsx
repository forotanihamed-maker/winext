import { Icon } from "../components/Icon";
import { href } from "../lib/preview";
import { hubUrl } from "../progress/navigation";
import type { Ctx } from "../types";
import type { AnchorHTMLAttributes } from "react";
import { YoyoPanel } from "./YoyoPanel";
import { clockText, elapsed, kilometres } from "./run";
import { RoutePlot } from "./RoutePlot";
import { RunWeek } from "./RunWeek";
import { useRun } from "./useRun";
import runnerArt from "../assets/running/start-runner.webp";
import "./running.css";

const speedNumber = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });

type SportNavigation = Pick<Ctx, "view" | "openSheet" | "back"> & { link: (to: string) => AnchorHTMLAttributes<HTMLAnchorElement> };

export function RunningView({ ctx, embedded = false }: { ctx: SportNavigation; embedded?: boolean }) {
  const running = useRun(ctx.view !== "yoyo");
  const { active, now, signal, notice } = running;
  const weekly = ctx.view === "run-week", yoyo = ctx.view === "yoyo";
  const paused = !!active && active.resumedAt === null;
  const fresh = active?.lastSeenAt != null && now - active.lastSeenAt < 15000;
  const speed = !paused && !signal && fresh ? active?.speedKmh : null;
  const distance = active?.trail.length ? kilometres(active.distanceM) : "--";
  const gpsText = signal || (active && !paused && !fresh ? "در انتظار موقعیت تازه…" : "");
  const challenge = ctx.link(embedded ? "./progress.html?screen=intro&item=domino" : hubUrl({ screen: "intro", item: "domino" }));

  return <main className={yoyo ? "run-scene yoyo-scene" : "run-scene"} dir="rtl">
    <h1 className="sr-only">{weekly ? "سابقه و برنامهٔ هفتگی دویدن" : yoyo ? "آزمون یویو" : "دویدن"}</h1>
    <div className="run-glass">
      <header className="run-header">
        <div className="sport-header-tools"><button type="button" className="run-menu icon-button" aria-label="منوی ورزش" popoverTarget="sport-menu"><Icon name="menu" /></button>
          <button type="button" className="run-menu icon-button page-return" aria-label="بازگشت به صفحهٔ قبل" onClick={()=>ctx.back("activities")}><Icon name="right"/></button></div>
        <nav id="sport-menu" className="sport-menu-panel" popover="auto" aria-label="پیوندهای ورزش" dir="rtl"
          onClick={e => { if ((e.target as Element).closest("a,button")) e.currentTarget.hidePopover(); }}>
          <a {...ctx.link(href("run-week"))}><Icon name="calendar-check" />سابقهٔ دویدن</a>
          <a href="./practice.html"><Icon name="camera" />تمرین با دوربین</a>
          {!embedded && <button type="button" onClick={() => ctx.openSheet("menu")}><Icon name="user" />منوی پروفایل</button>}
          <a {...ctx.link(embedded ? "/" : href("activities"))}><Icon name="right" />{embedded ? "بازگشت به برنامه" : "بازگشت به فعالیت‌ها"}</a>
        </nav>
        <nav className="run-tabs" aria-label="بخش‌های ورزش" dir="ltr">
          <a className="run-tab" aria-current={ctx.view === "run" ? "page" : undefined} {...ctx.link(href("run"))}><i className="sport-glyph" aria-hidden="true"/><span>دویدن</span><Icon name="double-right" /></a>
          <a className="yoyo-tab" aria-label="آزمون یویو" aria-current={yoyo ? "page" : undefined} {...ctx.link(href("yoyo"))}><i className="sport-glyph" aria-hidden="true"/><span lang="en">YO-YO test</span><Icon name="double-right" /></a>
          <a className="sport-tab" aria-current={weekly ? "page" : undefined} aria-label="ورزش، برنامهٔ هفتگی و سابقهٔ دویدن" {...ctx.link(href("run-week"))}><i className="sport-glyph" aria-hidden="true"/><span>ورزش</span><Icon name="double-right" /></a>
        </nav>
      </header>
      {yoyo ? <YoyoPanel /> : weekly ? <RunWeek now={now} revision={running.weekRevision} onRestChange={running.restChanged} /> : <>
        <section className="run-map" aria-label="نقشهٔ مسیر" data-live={!!active || undefined}>
          {!active ? <button className="run-start" type="button" disabled={!running.ready} onClick={() => void running.start()} aria-label="شروع دویدن">
            <img src={runnerArt} width="65" height="75" alt="" /><span>شروع</span>
          </button> : <>
            <RoutePlot trail={active.trail} />
            {!active.trail.length && <span className="run-no-fix"><Icon name="pin" />{paused ? "دویدن در مکث است" : "در انتظار موقعیت"}</span>}
            <div className="run-controls">
              <button onClick={() => void running.change(paused ? "resume" : "pause")}><Icon name={paused ? "play" : "pause"} />{paused ? "ادامه" : "مکث"}</button>
              <button onClick={() => void running.change("finish")}><Icon name="check" />پایان و ثبت</button>
            </div>
          </>}
        </section>
        <div className="run-data">
          <dl className="run-metrics" dir="ltr">
            <div><dt><span className="run-metric-art metric-speed" aria-hidden="true" />سرعت</dt><dd><output>{speed == null ? "--" : speedNumber.format(speed)}</output><small>km/h</small></dd></div>
            <div><dt><span className="run-metric-art metric-time" aria-hidden="true" />زمان</dt><dd><span role="timer" aria-label="زمان دویدن">{active ? clockText(elapsed(active, now)) : "--:--:--"}</span><small>hh:mm:ss</small></dd></div>
            <div><dt><span className="run-metric-art metric-distance" aria-hidden="true" />مسافت</dt><dd><output>{distance}</output><small>km</small></dd></div>
          </dl>
          {active && <div className="run-gps">
            {gpsText && <p role="status">{gpsText}</p>}
            {running.canRetryLocation && <button onClick={running.retryLocation}>تلاش دوباره برای مکان</button>}
            <small>{paused ? "زمان‌سنج متوقف است." : "مسیر هنگام باز بودن این صفحه ثبت می‌شود."}</small>
          </div>}
          {notice && <p className="run-feedback" role="status">{notice} {!active && <a {...ctx.link(href("run-week"))}>مشاهدهٔ سابقه</a>}</p>}
        </div>
      </>}
      {running.error && <p className="run-feedback" role="alert">{running.error} <button onClick={() => void running.refresh()}>تلاش دوباره</button></p>}
      <aside className="run-promo" aria-label="دومینوی موفقیت">
        <span className="run-premium" lang="en" dir="ltr"><Icon name="crown" /> PREMIUM</span>
        <div>
          <h2>{yoyo ? <a {...challenge} aria-label="ورود به چالش دومینوی موفقیت">دومینوی موفقیت!</a> : "دومینوی موفقیت!"}</h2>
          <p>{weekly ? "با گام‌های کوچک، هر روز بهتر از دیروز" : "با گام‌های کوچک، شخصیت حرفه‌ای بساز"}</p>
        </div>
        {!yoyo && <a className="run-challenge-entry" {...challenge}>ورود به چالش <Icon name="double-right" /></a>}
      </aside>
    </div>
  </main>;
}
