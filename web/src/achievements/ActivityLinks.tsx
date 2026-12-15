import { href } from "../lib/preview";
import partnersArt from "../assets/planner/partners.jpg";
import type { Ctx } from "../types";

const art = import.meta.glob<string>("../assets/achievements/*.png", {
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
      src={art["../assets/achievements/" + name + ".png"]}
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
      <div>
        {["D", "I", "S", "C"].map((letter, index) => {
          const routes = ["routines", "run", "calm", "mind"] as const;
          const labels = ["نظم شخصی", "دویدن", "آرامش درونی", "رشد ذهنی"];
          return (
            <a
              key={letter}
              style={{ backgroundPositionX: (index * 100) / 3 + "%" }}
              aria-label={labels[index]}
              {...ctx.link(href(routes[index]))}
            >
              {letter}
            </a>
          );
        })}
      </div>
      <a className="al-records" aria-label="بازگشت به نظم شخصی" {...ctx.link(href("activities"))}>
        R
      </a>
    </nav>
  );
}

export function AchievementBack({ ctx }: { ctx: Ctx }) {
  return (
    <button className="achievement-back" type="button" onClick={() => ctx.back("activities")}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M2 11 12 2l10 9h-3v10h-5v-6h-4v6H5V11Z" />
      </svg>{" "}
      بازگشت
    </button>
  );
}
