import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Icon } from "../components/Icon";
import poster from "../assets/help/tutorial-sunset.webp";
import { lessons } from "./lessons";
import type { LessonId } from "./lessons";

const tabs: LessonId[] = ["progress", "home", "personal"];
const symbols = { progress: "growth", home: "☆", personal: "user" } as const;

function GuideVideo({ topic, embedded }: { topic: LessonId; embedded: boolean }) {
  const lesson = lessons[topic];
  const video = useRef<HTMLVideoElement>(null);
  const [packagedUrl, setPackagedUrl] = useState("");
  const url = embedded ? packagedUrl : lesson.film;
  const [error, setError] = useState(false);
  const [started, setStarted] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let localUrl = "";
    // The Android asset bridge serves bundled files as streams. Give its player a seekable blob.
    async function load() {
      try {
        const response = await fetch(lesson.film, { signal: controller.signal });
        if (!response.ok) throw Error("media");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        localUrl = URL.createObjectURL(blob);
        setPackagedUrl(localUrl);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    if (embedded) void load();
    const pause = () => video.current?.pause();
    const visibility = () => { if (document.hidden) pause(); };
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      controller.abort();
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", visibility);
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [lesson.film, attempt, embedded]);
  async function play() {
    try { await video.current?.play(); }
    catch (e) { if ((e as DOMException).name !== "AbortError") setError(true); }
  }
  return <div className="help-video" data-started={started || undefined}>
    <video key={attempt} ref={video} src={url || undefined} aria-label={`راهنمای ویدئویی ${lesson.label}`}
      poster={poster} playsInline preload="metadata" controls onPlaying={() => setStarted(true)}
      onEnded={() => setStarted(false)} onError={() => { if (url) setError(true); }} />
    {!started && <div className="help-poster">
      <div className="help-poster-title"><b>وینکست</b><span>{topic === "home" ? "آغاز یک نسخه بهتر از خودت" : lesson.title}</span><small>{topic === "progress" ? "پیش‌نمایش طرح" : "راهنمای برنامه"}</small></div>
      {!error && <button className="help-play" type="button" aria-label={`پخش راهنمای ${lesson.label}`} onClick={() => void play()} disabled={!url}><Icon name="play" /></button>}
    </div>}
    {error && <div role="status" className="help-media-error">پخش ویدئو ممکن نشد. متن راهنما در «مشاهدهٔ بیشتر» در دسترس است.
      <button type="button" onClick={() => { setError(false); setStarted(false); setPackagedUrl(""); setAttempt(n => n + 1); }}>تلاش دوباره</button></div>}
  </div>;
}

export function Tutorial({ close, embedded }: { close: () => void; embedded: boolean }) {
  const [topic, setTopic] = useState<LessonId>("home");
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const lesson = lessons[topic];
  function onKey(event: KeyboardEvent, index: number) {
    let next;
    if (event.key === "ArrowLeft") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowRight") next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault(); setTopic(tabs[next]); buttons.current[next]?.focus();
  }
  return <article className="help-guide">
    <header className="help-guide-title"><span className="help-movie-icon" aria-hidden="true"><Icon name="play" /></span>
      <h1 id="help-title" tabIndex={-1}>آموزش برنامه</h1>
      <button className="help-close" type="button" aria-label="بستن آموزش برنامه" onClick={close}><Icon name="close" /></button>
    </header>
    <GuideVideo key={topic} topic={topic} embedded={embedded} />
    <div className="help-tabs" role="tablist" aria-label="بخش آموزش" dir="rtl">
      {tabs.map((key, index) => <button ref={el => { buttons.current[index] = el; }} type="button" key={key} id={"help-tab-" + key}
        role="tab" aria-selected={topic === key} aria-controls={"help-panel-" + key} tabIndex={topic === key ? 0 : -1}
        onClick={() => setTopic(key)} onKeyDown={event => onKey(event, index)}>
        {key === "home" ? <span className="help-star" aria-hidden="true">☆</span> : <Icon name={symbols[key]} />}
        <span>{lessons[key].label}</span>
      </button>)}
    </div>
    {tabs.map(key => <section key={key} id={"help-panel-" + key} className="help-lesson" role="tabpanel"
      aria-labelledby={"help-tab-" + key} hidden={topic !== key}>
      {topic === key && <>
        <h2><Icon name="target" />{key === "home" ? "این برنامه برای چه کسانی طراحی شده؟" : lesson.title}</h2>
        <p>{lesson.intro}</p>
        <div className="help-feature-list"><h2>{key === "home" ? "در این برنامه چه چیزهایی خواهید داشت؟" : "در این راهنما"}</h2>
          <ul>{lesson.features.map(f => <li key={f}><Icon name="check" />{f}</li>)}</ul>
        </div>
        <details><summary><span className="help-more">مشاهدهٔ بیشتر</span><span className="help-less">بستن توضیحات</span></summary>
          <ol>{lesson.steps.map(step => <li key={step}>{step}</li>)}</ol>
        </details>
      </>}
    </section>)}
  </article>;
}
