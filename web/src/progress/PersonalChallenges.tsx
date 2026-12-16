import { useState } from "react";
import { Icon } from "../components/Icon";
import { useChallengeLibrary } from "./accountChallenges";
import { hubUrl } from "./navigation";
import { mediaKey, today } from "./model";
import { useLocalFile } from "./useLocalFile";

function DiscChallengeCard({ item, title, day, owner, logoId }: { item: string; title: string; day: number; owner:boolean; logoId?:string | null }) {
  const { url } = useLocalFile(mediaKey(item, "logo"));
  const logo = logoId ? "/api/media/" + logoId + "/content" : url;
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
  const { rows } = useChallengeLibrary();
  const challenges = rows.flatMap((r) => {
    if (r.type === "challenge" && r.publication?.status === "approved" && (r.publication.owner || r.publication.joined))
      return [{key:r.key,item:r.key,title:r.title,start:r.start,days:r.days,owner:r.publication.owner,logoId:r.publication.logoId}];
    if (r.type === "challenge" && (r.status === "personal" || r.status === "prepared" || (r.fixed && r.start)))
      return [{ key: r.key, item: r.key, title: r.title, start: r.start, days: r.days, owner:r.status === "prepared", logoId:r.account?.logoId }];
    if (r.type === "participation")
      return [{ key: r.key, item: r.item, title: r.title, start: r.start, days: r.days, owner:false, logoId:null }];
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
      {active.map(({ c, day }) => <DiscChallengeCard key={c.key} item={c.item} title={c.title} day={day} owner={c.owner} logoId={c.logoId} />)}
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
