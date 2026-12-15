import { useState } from "react";
import { Icon } from "../components/Icon";
import { useProgressData } from "./storage";
import { hubUrl } from "./navigation";
import { mediaKey, today } from "./model";
import { useLocalFile } from "./useLocalFile";

function DiscChallengeCard({ item, title, day, owner }: { item: string; title: string; day: number; owner:boolean }) {
  const { url: logo } = useLocalFile(mediaKey(item, "logo"));
  const [unreadable, setUnreadable] = useState<string>();
  return (
    <a className="disc-challenge-card" href={hubUrl({ screen: owner ? "coach" : "day", item, day })} aria-label={title} title={title}>
      {logo && logo !== unreadable && <img src={logo} alt="" onError={() => setUnreadable(logo)} />}
      {(!logo || logo===unreadable) && <b dir="auto">{title}</b>}
      <span className="disc-challenge-play" aria-hidden="true"><Icon name="double-right"/></span>
    </a>
  );
}

export function PersonalChallenges({ date = today(), cards = false }: { date?: string; cards?: boolean }) {
  const { rows } = useProgressData();
  const challenges = rows.flatMap((r) => {
    if (r.type === "challenge" && (r.status === "personal" || r.status === "prepared"))
      return [{ key: r.key, item: r.key, title: r.title, start: r.start, days: r.days, owner:r.status === "prepared" }];
    if (r.type === "participation")
      return [{ key: r.key, item: r.item, title: r.title, start: r.start, days: r.days, owner:false }];
    return [];
  });
  const active = challenges
    .map((c) => ({
      c,
      day: Math.floor((Date.parse(date + "T00:00:00Z") - Date.parse(c.start + "T00:00:00Z")) / 86400000) + 1,
    }))
    .filter(({ c, day }) => day >= 1 && day <= c.days);
  if (!active.length) return null;
  if (cards) return (
    <nav className="disc-challenge-list" aria-label="چالش‌های من">
      {active.map(({ c, day }) => <DiscChallengeCard key={c.key} item={c.item} title={c.title} day={day} owner={c.owner} />)}
    </nav>
  );
  return (
    <section className="goal-section ph-planner">
      <header className="section-title">
        <h2>
          <Icon name="target" />
          چالش‌های من
        </h2>
        <span />
      </header>
      {active.map(({ c, day }) => (
        <a key={c.key} href={hubUrl({ screen: c.owner ? "coach" : "day", item: c.item, day })}>
          {c.title}
          <Icon name="left" />
        </a>
      ))}
    </section>
  );
}
