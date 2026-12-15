import { useRef, useState } from "react";
import { Icon } from "./Icon";
import { asset } from "../lib/preview";

const podcastFiles = import.meta.glob<string>("../assets/audio/{focus,calm}-podcast.{mp3,m4a,ogg}", {
  eager: true,
  import: "default",
  query: "?url",
});

export function SoundCard({ mind }: { mind: boolean }) {
  const topic = mind ? "رشد ذهنی" : "آرامش درونی";
  const prefix = mind ? "focus" : "calm";
  const podcastUrl = Object.entries(podcastFiles).find(([file]) => file.includes("/" + prefix + "-podcast."))?.[1];
  const [podcast, setPodcast] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const audio = useRef<HTMLAudioElement>(null);
  const source = podcast ? podcastUrl : asset("forest-rain.mp3");
  function switchTrack() {
    audio.current?.pause();
    setPlaying(false);
    setError("");
    setPodcast(!podcast);
  }
  async function toggle() {
    const player = audio.current;
    if (!player || !source) return;
    if (!player.paused) {
      player.pause();
      return;
    }
    setError("");
    try {
      await player.play();
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError("پخش ممکن نشد. دوباره امتحان کنید.");
    }
  }
  const track = podcast ? "پادکست " + topic : "صدای باران";
  return (
    <section className="sound-card" dir="ltr" aria-label={mind ? "صداهای رشد ذهنی" : "موسیقی آرامش‌بخش"}>
      <span className="sound-icon">
        <Icon name="headphones" />
      </span>
      <div className="sound-copy" aria-live="polite">
        <strong dir="rtl">
          {podcast ? "پادکست رایگان " + topic : mind ? "موسیقی تمرکز و یادگیری" : "موسیقی آرامش‌بخش"}
        </strong>
        <span dir={podcast || error ? "rtl" : "ltr"}>
          {error || (podcast ? (source ? "آمادهٔ پخش" : "در انتظار انتشار") : "Forest Rain")}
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
        className="icon-button sound-next"
        type="button"
        aria-label={podcast ? "بازگشت به موسیقی" : "رفتن به پادکست رایگان"}
        onClick={switchTrack}
      >
        <Icon name={podcast ? "left" : "right"} />
      </button>
      <button
        className="icon-button sound-button"
        type="button"
        disabled={!source}
        aria-pressed={playing}
        aria-label={(playing ? "توقف " : "پخش ") + track}
        onClick={() => void toggle()}
      >
        <Icon name={playing ? "pause" : "play"} />
      </button>
      <audio
        key={source || "pending"}
        ref={audio}
        src={source}
        preload="none"
        loop={!podcast}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
    </section>
  );
}
