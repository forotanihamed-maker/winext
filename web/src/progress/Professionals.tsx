import { useState } from "react";
import { Icon, type IconName } from "../components/Icon";
import { GrowthPath } from "../profile/GrowthPath";
import { ProfileLink } from "../profile/ProfileLink";
import { PublicCard } from "../profile/PublicCard";
import { toPublicProfile } from "../profile/sample";
import { useSample } from "../profile/useSample";
import portrait from "../assets/profile/public-portrait.webp";
import earth from "../assets/progress/rank-earth.webp";
import membershipArt from "../assets/progress/membership.webp";
import productResults from "../assets/progress/store-results.webp";
import { getCard, medalArt, medals } from "./catalog";
import { fa, mediaKey } from "./model";
import { HubLink, Panel, SavedFile } from "./ui";
import { useHub } from "./context";
import { embedded } from "./navigation";

import { leaderboard, organizers, samplePeople } from "./catalog";
const sections: [string, string, IconName][] = [
  ["discipline", "حرفه‌ای‌ها", "crown"],
  ["organizers", "برگزارکنندگان", "people"],
  ["mine", "افتخارات من", "star"],
  ["hall", "تالار افتخار", "trophy"],
];
export function Professionals() {
  const { route } = useHub(),
    acct = useSample();
  const section = sections.find(([key]) => key === route.section)?.[0] ?? "discipline";
  const member = samplePeople.find((p) => p.id === route.item);
  return (
    <section className="ph-professionals">
      <h2>
        <Icon name="crown" />
        حرفه‌ای‌ها
      </h2>
      <nav className="ph-four" aria-label="بخش‌های حرفه‌ای‌ها">
        {sections.map(([key, title, icon]) => (
          <HubLink
            key={key}
            to={{ screen: "pros", section: key }}
            aria-current={section === key ? "page" : undefined}
          >
            <Icon name={icon} />
            {title}
          </HubLink>
        ))}
      </nav>
      {section === "hall" ? (
        <MedalGallery />
      ) : section === "mine" ? (
        <div className="ph-personal-awards">
          <PublicCard profile={toPublicProfile(acct)} language={acct.language} />
          <ProfileLink section="public" className="ph-preview-link">
            مشاهدهٔ پروفایل عمومی
          </ProfileLink>
          <HubLink className="ph-secondary" to={{ screen: "honors", section: "performance" }}>
            <Icon name="growth" />
            افتخارات و عملکرد
          </HubLink>
          <p className="ph-note">نشان‌های کسب‌شده پس از اتصال حساب نمایش داده می‌شوند.</p>
        </div>
      ) : (
        <>
          <ol
            className="ph-podium"
            aria-label={section === "discipline" ? "برترین‌ها در دیسیپلین" : "برگزارکنندگان برتر"}
          >
            {(section === "discipline" ? leaderboard : organizers).map((p) => (
              <li key={p.id} data-rank={p.rank}>
                <HubLink to={{ screen: "pros", section, item: p.id }}>
                  <span className="ph-rank-no">
                    <Icon name="crown" />
                    {p.rank}
                  </span>
                  <div className="ph-rank-name">
                    <strong dir="ltr">{p.name}</strong>
                    <small>🇮🇷 ایران</small>
                    <span>{"score" in p ? fa(p.score) + " امتیاز" : "تعداد شرکت‌کنندگان · —"}</span>
                  </div>
                  {"level" in p && (
                    <b className="ph-rank-level" dir="ltr">
                      {p.level}%
                    </b>
                  )}
                  <img src={portrait} alt="" />
                </HubLink>
              </li>
            ))}
          </ol>
          <p className="ph-note">
            نمونهٔ طراحی رتبه‌بندی ·{" "}
            {section === "discipline" ? "بر اساس دیسیپلین" : "بر اساس تعداد شرکت‌کنندگان"}
          </p>
          <img className="ph-earth" src={earth} alt="" />
        </>
      )}
      {member && (
        <Panel title="پروفایل عمومی" fallback={{ screen: "pros", section }}>
          <div className="ph-member">
            <img src={portrait} alt="" />
            <h3 dir="ltr">{member.name}</h3>
            <span dir="ltr">@{member.id}</span>
            <p>ایران · پروفایل نمونه</p>
          </div>
        </Panel>
      )}
    </section>
  );
}
function MedalGallery() {
  const { route } = useHub(),
    selected = medals.findIndex((_, i) => route.item === "medal-" + i);
  return (
    <>
      <div className="ph-medals">
        {medals.map((name, i) => (
          <HubLink key={name} to={{ screen: "pros", section: "hall", item: "medal-" + i }}>
            <img src={medalArt[i]} alt="" />
            <strong>{name}</strong>
          </HubLink>
        ))}
      </div>
      {selected >= 0 && (
        <Panel title={medals[selected]} fallback={{ screen: "pros", section: "hall" }}>
          <div className="ph-member">
            <img src={medalArt[selected]} alt="" />
            <p>نمونهٔ نشان در تالار افتخار</p>
          </div>
        </Panel>
      )}
    </>
  );
}
export function Honors() {
  const { route } = useHub(),
    [week, setWeek] = useState(false);
  return (
    <div className="ph-performance">
      <h2>
        <Icon name="star" /> افتخارات و عملکرد
      </h2>
      <section className="ph-box">
        <h3>عکس یادگاری</h3>
        <p>عکس این چالش را روی دستگاه نگه دارید.</p>
        <SavedFile id={mediaKey(route.item || "personal", "souvenir")} accept="image" label="انتخاب عکس" />
      </section>
      <section className="ph-box">
        <img className="ph-award-art" src={medalArt[1]} alt="" />
        <h3>مدال افتخار</h3>
        <p>نمونهٔ فایل مدال باشگاه پنج‌صبحی‌ها</p>
        <a
          className="ph-secondary"
          href={
            embedded()
              ? "/save-medal?asset=" + encodeURIComponent(new URL(medalArt[1], location.href).pathname)
              : medalArt[1]
          }
          download={embedded() ? undefined : "winext-medal.webp"}
        >
          <Icon name="download" />
          دریافت نمونهٔ مدال
        </a>
      </section>
      <section className="ph-box">
        <button type="button" className="ph-secondary" aria-expanded={week} onClick={() => setWeek(!week)}>
          <Icon name="growth" />
          عملکرد ۷ روز گذشته
        </button>
        {week && <GrowthPath en={false} />}
      </section>
      <HubLink className="ph-preview-link" to={{ screen: "pros", section: "hall" }}>
        تالار افتخار
      </HubLink>
    </div>
  );
}
export function Membership({onBack}: {onBack:()=>void}) {
  const { route } = useHub();
  const [selected, setSelected] = useState("");
  const home = route.section === "home";
  return <section className="membership-page">
    <header className={"membership-hero " + (home ? "athlete-offer" : "growth-offer")}>
      {home && <img src={membershipArt} alt="" />}
      <div>{home ?
        <div className="offer-title"><button type="button" aria-label="بازگشت" onClick={onBack}><Icon name="left"/></button>
          <h2><Icon name="crown" />حساب ویژه</h2></div> :
        <h2 className="sr-only">حساب ویژه</h2>}
        <p dir="rtl">داخل <b>۲ ماه</b><br/>به اندازه <b>یک سال</b> رشد کن!</p>
      </div>
    </header>
    <div className="membership-list">{membershipPlans.map(plan =>
      <article key={plan.id} className={"membership-tier tier-" + plan.id}>
        <div className="tier-summary">
          {plan.id === "plus" && <><span className="tier-offer">★ پیشنهاد ویژه</span><b className="tier-badge">پرو+</b></>}
          <i className="tier-symbol" aria-hidden="true"/>
          <h3>{plan.name}</h3><p>{plan.term}</p>
          {plan.id === "free" ? <span className="tier-free-price">★ {plan.price}</span> :
            <button type="button" className="tier-price" aria-label={"جزئیات قیمت " + plan.name}
              aria-expanded={selected === plan.id} onClick={() => setSelected(selected === plan.id ? "" : plan.id)}>
              <strong>{plan.price}</strong><small>تومان</small><i aria-hidden="true">+</i>
            </button>}
        </div>
        <div className="tier-detail"><ul>{plan.features.map(([icon, text]) =>
          <li key={text}><Icon name={icon} />{text}</li>)}</ul>
          {plan.id === "free" ? <ProfileLink section="invite" className="tier-action">دعوت دوستان <Icon name="left" /></ProfileLink> :
            <button type="button" className="tier-action" aria-pressed={selected === plan.id}
              onClick={() => setSelected(plan.id)}>انتخاب {plan.name} <Icon name="left" /></button>}
        </div>
        {selected === plan.id && <p className="tier-selection" role="status">{plan.name} · {plan.price} تومان · دو ماه. خرید پس از اتصال درگاه فعال می‌شود.</p>}
      </article>
    )}</div>
  </section>;
}

const membershipPlans: {id:string; name:string; term:string; price:string; features:[IconName,string][]}[] = [
  {id:"plus", name:"اشتراک پرو+", term:"دو ماه دسترسی به چالش و تمرین‌ها", price:"۱٬۳۶۵٬۰۰۰",
    features:[["calendar-check","دیدن تمامی روزهای چالش"],["shield","ورود بدون محدودیت در چالش"],
      ["bell","یادآوری تمامی کارهای روزمره و سالانه"],["crown","تمامی امکانات اشتراک پرو"]]},
  {id:"pro", name:"اشتراک پرو", term:"دو ماه دسترسی به چالش و تمرین‌ها", price:"۳۶۵٬۰۰۰",
    features:[["duel","ورود بدون محدودیت در دوئل"],["calendar-check","ورود به ۴ چالش در ماه"],
      ["pencil","طراحی ۲ چالش در ماه"],["user","تمامی امکانات عادی"]]},
  {id:"free", name:"اشتراک عادی", term:"ورود به چالش عمومی با سه دعوت پذیرفته‌شده", price:"رایگان",
    features:[["target","ساخت بدون محدودیت چالش خصوصی"],["trophy","توانایی ثبت رکورد"],
      ["headphones","استفاده از موسیقی و پادکست اپلیکیشن"],["people","ورود به چالش با دعوت ۳ دوست"]]},
];
export function Product() {
  const { route } = useHub(),
    product = getCard(route.item || "skin");
  return (
    <Panel title="جزئیات محصول" fallback={{ tab: "store" }}>
      {product?.type === "product" ? (
        <>
          <div className="ph-product-main">
            <img src={product.art} alt={product.title} />
            <div>
              <h3>{product.title}</h3>
              <p>{product.subtitle}</p>
              <small>نمونهٔ ویترین</small>
            </div>
          </div>
          <img className="ph-results" src={productResults} alt="تصاویر نمونهٔ معرفی محصول در طرح مرجع" />
          <p className="ph-note">
            مشخصات نهایی محصول، قیمت و امکان سفارش با انتشار کاتالوگ فروشگاه نمایش داده می‌شود.
          </p>
          <button disabled className="ph-primary">
            <Icon name="bag" />
            خرید محصول
          </button>
        </>
      ) : (
        <p>محصول پیدا نشد.</p>
      )}
    </Panel>
  );
}
