import { Icon } from "../components/Icon";
import type { IconName } from "../components/Icon";
import { Avatar } from "./ProfileLink";
import type { PublicProfile, Language } from "./sample";

import levelBadge from "../assets/profile/award-level.webp";
import morningBadge from "../assets/profile/award-morning.webp";
import strengthBadge from "../assets/profile/award-strength.webp";

const badges = {
  level: [levelBadge, "عضو کلاب ۵۰ درصدی‌ها", "Top 50% club"],
  morning: [morningBadge, "چالش ۵ صبحی‌ها", "5 AM challenge"],
  strength: [strengthBadge, "چالش حجم گرفتن", "Strength challenge"],
} as const;

export function PublicCard({ profile, language }: { profile: PublicProfile; language: Language }) {
  const en = language === "en";
  const { performance } = profile;
  const format = new Intl.NumberFormat(en ? "en" : "fa", { useGrouping: false });
  const stats: [IconName, string, number][] = [["star", en ? "Total points" : "کل امتیاز", performance.points], ["trophy", en ? "Honors" : "افتخارات", performance.honors],
    ["flame", en ? "Completed challenges" : "چالش‌های تکمیل‌شده", performance.challenges], ["duel", en ? "Duels won" : "دوئل‌های پیروز", performance.wins]];
  return <div className="person-public">
    <div className="person-public-hero"><Avatar jpeg={profile.avatarJpeg} variant="public"/><div>
      <h2 dir="auto">{profile.displayName}</h2><p><Icon name="pin"/><bdi>{profile.nationality}</bdi></p>
    </div></div>
    <ul className="person-stats">{stats.map(([icon, label, value]) => <li key={icon}><Icon name={icon}/><strong>{format.format(value)}</strong><span>{label}</span></li>)}</ul>
    <section className="person-panel person-history"><h2><Icon name="crown"/>{en ? "Honors and performance" : "افتخارات و عملکرد"}</h2>
      <ul className="person-awards">{performance.recent.map(({ badge, date }) => <li key={badge}>
        <img src={badges[badge][0]} alt=""/><strong>{badges[badge][en ? 2 : 1]}</strong>
        <span dir="ltr">{en ? date : date.replace(/\d/g, n => format.format(Number(n)))}</span>
      </li>)}</ul>
      <p className="person-note">{en ? "These figures and achievements are design samples." : "این اعداد و افتخارات، نمونه‌های نمایشی طرح هستند."}</p>
    </section>
  </div>;
}
