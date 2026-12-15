import { href } from "../lib/preview";
import partnersArt from "../assets/planner/partners.jpg";
import swimmer from "../assets/achievements/swimmer.svg";
import type { Ctx } from "../types";

const art = import.meta.glob<string>(["../assets/achievements/*.png", "!../assets/achievements/swim.png"], {
  eager: true,
  import: "default",
  query: "?url",
});
export function Art({ name }: { name: string }) {
  return (
    <img
      alt=""
      className="achievement-art"
      data-art={name}
      src={name === "swim" ? swimmer : art["../assets/achievements/" + name + ".png"]}
    />
  );
}

export function PartnerIcon() {
  return <img className="activity-partners" src={partnersArt} alt="" />;
}

export function ActivityLinks({ ctx }: { ctx: Ctx }) {
  return (
    <nav className="achievement-links" dir="ltr" aria-label="میان‌برهای نظم شخصی">
      <a className="al-partners" aria-label="همنورد من" {...ctx.link(href("companions"))}>
        <PartnerIcon />
      </a>
      <div className="neon-frame">
        {["D", "I", "S", "C"].map((letter, index) => {
          const routes = ["routines", "run", "calm", "mind"] as const;
          const labels = ["نظم شخصی", "ورزش", "آرامش درونی", "رشد ذهنی"];
          return (
            <a
              key={letter}
              className="neon-frame"
              aria-label={labels[index]}
              {...ctx.link(href(routes[index]))}
            >
              {letter}
            </a>
          );
        })}
      </div>
      <a className="al-records neon-frame" aria-label="بازگشت به نظم شخصی" {...ctx.link(href("activities"))}>
        R
      </a>
    </nav>
  );
}

export function AchievementBack({ ctx }: { ctx: Ctx }) {
  return (
    <button className="achievement-back neon-frame" type="button" onClick={() => ctx.back("activities")}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M2 11 12 2l10 9h-3v10h-5v-6h-4v6H5V11Z" />
      </svg>{" "}
      بازگشت
    </button>
  );
}
