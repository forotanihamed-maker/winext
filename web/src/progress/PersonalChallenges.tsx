import { Icon } from "../components/Icon";
import { useProgressData } from "./storage";
import { hubUrl } from "./navigation";
import { today } from "./model";

export function PersonalChallenges({ date = today() }: { date?: string }) {
  const { rows } = useProgressData();
  const challenges = rows.flatMap((r) => {
    if (r.type === "challenge" && r.status === "personal")
      return [{ key: r.key, item: r.key, title: r.title, start: r.start, days: r.days }];
    if (r.type === "participation")
      return [{ key: r.key, item: r.item, title: r.title, start: r.start, days: r.days }];
    return [];
  });
  const active = challenges
    .map((c) => ({
      c,
      day: Math.floor((Date.parse(date + "T00:00:00Z") - Date.parse(c.start + "T00:00:00Z")) / 86400000) + 1,
    }))
    .filter(({ c, day }) => day >= 1 && day <= c.days);
  if (!active.length) return null;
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
        <a key={c.key} href={hubUrl({ screen: "day", item: c.item, day })}>
          {c.title}
          <Icon name="left" />
        </a>
      ))}
    </section>
  );
}
