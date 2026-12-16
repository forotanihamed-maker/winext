import { useRef } from "react";
import { publicationLabels, publicDraft } from "./publicChallenges";
import { hasAccountSession } from "../account/api";
import { DuelCard, LiveDuelCards } from "./DuelCards";
import { Icon, type IconName } from "../components/Icon";
import { ProfileLink } from "../profile/ProfileLink";
import { useSample } from "../profile/useSample";
import { roomCode } from "../duels/links";
import { catalogue, matches, type Card } from "./catalog";
import { samplePeople } from "./catalog";
import { editEntry } from "./storage";
import { fa, newChallenge, type Challenge, type Mode } from "./model";
import { visit, type Tab } from "./navigation";
import { FavoriteButton, HubLink, Panel } from "./ui";
import { useHub } from "./context";
import { liveDuelUrl } from "./navigation";
import sampleResults from "../assets/progress/store-results.webp";
import { accountChallengesEnabled, supportLabels } from "./accountChallenges";

const tabs: [Tab, string, IconName][] = [
  ["duel", "دوئل", "duel"],
  ["challenges", "چالش‌ها", "growth"],
  ["store", "فروشگاه", "bag"],
];
export function CreateMenu() {
  const { rows, run, ready, viewerId } = useHub(),
    busy = useRef(false);
  async function create(mode: Mode) {
    if (busy.current || !ready) return;
    if (mode === "private" && accountChallengesEnabled()) {
      visit({ screen: "private", item: "new:" + crypto.randomUUID() });
      return;
    }
    if (mode==="public" && accountChallengesEnabled() && !viewerId) return;
    busy.current = true;
    const c =
      rows.find((x): x is Challenge => x.type === "challenge" && x.mode === mode && x.status === "draft" &&
        x.submission?.viewerId === viewerId && !x.submission?.revision) ??
      (mode==="public" && viewerId ? publicDraft(viewerId) : newChallenge(mode));
    if (await run(() => editEntry<Challenge>(c.key, (old) => old ?? c))) visit({ screen: mode, item: c.key });
    busy.current = false;
  }
  return (
    <Panel title="ایجاد">
      <div className="ph-create-menu">
        <button disabled={!ready} onClick={() => void create("private")}>
          <Icon name="people" />
          ایجاد چالش خصوصی
          <Icon name="left" />
        </button>
        <button disabled={!ready || accountChallengesEnabled() && !viewerId} onClick={() => void create("public")}>
          <Icon name="lock" />
          ایجاد چالش عمومی<small lang="en">PRO</small>
          <Icon name="left" />
        </button>
        <HubLink to={{ tab: "duel", screen: "duel-new" }}>
          <Icon name="duel" />
          ایجاد دوئل
          <Icon name="left" />
        </HubLink>
      </div>
    </Panel>
  );
}
function CardView({ card }: { card: Card }) {
  if (card.type === "product")
    return (
      <article className="ph-shop-card">
        <div className="ph-product-main">
          <img src={card.art} alt={card.title} />
          <div>
            <small>نمونهٔ ویترین</small>
            <h2>{card.title}</h2>
            <p>{card.subtitle}</p>
            <ul>
              <li>مجموعهٔ محصولات پوستی</li>
              <li>تصاویر معرفی و مقایسه</li>
            </ul>
            <HubLink className="ph-primary" to={{ tab: "store", screen: "product", item: card.id }}>
              <Icon name="bag" />
              مشاهدهٔ محصول
            </HubLink>
          </div>
        </div>
        <figure className="ph-store-examples">
          <figcaption>تصاویر معرفی محصول</figcaption>
          <img src={sampleResults} alt="سه جفت تصویر در طرح نمونهٔ فروشگاه" />
          <div>
            <span>قبل و بعد</span>
            <span>قبل و بعد</span>
            <span>قبل و بعد</span>
          </div>
        </figure>
      </article>
    );
  if (card.duel) {
    return <DuelCard card={card} />;
  }
  const domino = card.id === "domino";
  return (
    <article className={"ph-challenge-card " + (domino ? "ph-domino" : "ph-club")}>
      <img src={card.art} alt="" />
      <span className="ph-premium" lang="en">
        <Icon name="crown" /> PREMIUM
      </span>
      <FavoriteButton item={card.id} title={card.title} />
      <div className="ph-challenge-copy">
        <h2 dir="rtl">{card.title}</h2>
        <p dir="rtl">{card.subtitle}</p>
      </div>
      <HubLink
        className="ph-start"
        aria-label={"شروع چالش " + card.title}
        to={{ screen: "intro", item: card.id }}
      >
        <span lang="en">Start</span>
        <Icon name="double-right" />
      </HubLink>
    </article>
  );
}
function DraftRow({ c }: { c: Challenge }) {
  const p = c.publication;
  const screen = p ? p.status !== "approved" ? "intro" : p.owner ? "coach" : p.joined ? "day" : "intro" :
    c.status === "personal" || c.mode === "fixed" ? "day" : c.status === "prepared" ? "coach" : c.mode;
  return (
    <div className="ph-draft-row">
      <HubLink to={{ screen, item: c.key }}>
        {p?.logoId && p.status!=="expired" && p.status!=="rejected" ?
          <img className="ph-public-logo" src={"/api/media/"+p.logoId+"/content"} loading="lazy" alt=""/> :
          <Icon name={c.mode === "private" ? "lock" : "people"} />}
        <span>
          <b>{c.title || "چالش بدون عنوان"}</b>
          <small>
            {p ? (p.reviewer ? "بررسی چالش عمومی" : p.owner ? publicationLabels[p.status] : p.joined ? "چالش من" : "چالش عمومی") :
              c.fixed ? (c.start ? "چالش ثابت من" : "پیوستن به چالش ثابت") :
              c.account ? supportLabels[c.account.status] :
              c.status === "personal" ? "چالش شخصی من" : c.status === "prepared" ? "آمادهٔ ارسال" : "پیش‌نویس"}{" "}
            · {fa(c.days)} روز
          </small>
        </span>
        <Icon name="left" />
      </HubLink>
      {c.status === "personal" && (
        <HubLink aria-label={"ویرایش " + c.title} to={{ screen: "private", item: c.key }}>
          <Icon name="pencil" />
        </HubLink>
      )}
    </div>
  );
}
export function Browse() {
  const { route, rows, ready } = useHub(),
    profile = useSample(),
    fav = route.screen === "favorites",
    q = route.q;
  const liveDuels = hasAccountSession();
  const showLiveDuels = liveDuels && (route.tab === "duel" || fav || !!q);
  const liked = new Set(rows.filter((x) => x.type === "favorite").map((x) => x.item));
  const results = catalogue.filter(
    (c) =>
      !(liveDuels && c.type === "duel") && (!fav || liked.has(c.id)) &&
      (q
        ? matches(q, c.title, c.keywords, c.id)
        : fav || c.type === ({ duel: "duel", store: "product", challenges: "challenge" } as const)[route.tab])
  );
  const people = q && !fav ? samplePeople.filter((p) => matches(q, p.id, p.name)) : [];
  const localPerson = q && !fav && matches(q, profile.displayName, "winext-local");
  const code = !fav && roomCode.test(q.trim());
  const drafts = rows.filter(
    (x): x is Challenge =>
      x.type === "challenge" &&
      !fav &&
      (q ? matches(q, x.title, x.category, x.key) : route.tab === "challenges")
  );
  const catalogMode = !q && !fav,
    tab = route.tab;
  return (
    <div className="ph-browse">
      <div className="ph-search" dir="ltr">
        <Icon name="search" />
        <input
          type="search"
          dir="auto"
          placeholder="جستجو"
          aria-label="جست‌وجو در پیشرفت"
          value={q}
          maxLength={100}
          onChange={(e) => visit({ tab, screen: fav ? "favorites" : "browse", q: e.target.value }, true)}
        />
        <HubLink
          className="ph-saved"
          to={fav ? { tab } : { tab, screen: "favorites" }}
          aria-label="علاقه‌مندی‌ها"
          aria-current={fav ? "page" : undefined}
        >
          <Icon name="heart" />
        </HubLink>
      </div>
      <nav className="ph-tabs" aria-label="بخش‌های پیشرفت">
        {tabs.map(([id, label, icon]) => (
          <HubLink key={id} to={{ tab: id }} aria-current={tab === id && !fav ? "page" : undefined}>
            <Icon name={icon} />
            {label}
          </HubLink>
        ))}
      </nav>
      <div className="ph-results-scroll" key={tab+":"+fav} role="region" aria-label="فهرست نتایج" tabIndex={0}>
      {fav && (
        <h2 className="ph-section-title">
          <Icon name="heart" />
          علاقه‌مندی‌ها
        </h2>
      )}
      {q && <h2 className="ph-section-title">نتایج جست‌وجو</h2>}
      {showLiveDuels && <LiveDuelCards query={q} favorites={fav ? liked : undefined} showEmpty={route.tab === "duel" || (fav && !results.length)} />}
      {catalogMode ? (
        <>
          {results[0] && <CardView card={results[0]} />}
          {tab === "duel" && results[1] && <CardView card={results[1]} />}
          {tab === "challenges" && (
            <section className="ph-more">
              {drafts.map((c) => (
                <DraftRow key={c.key} c={c} />
              ))}
              {results.slice(1).map((c) => (
                <CardView key={c.id} card={c} />
              ))}
            </section>
          )}
          {tab === "duel" && (
            <>
              <a className="ph-secondary" href={liveDuelUrl()}>
                دوئل‌های حساب و اتاق‌های آنلاین
              </a>
              <section className="ph-more">
                {results.slice(2).map((c) => (
                  <CardView key={c.id} card={c} />
                ))}
              </section>
            </>
          )}
        </>
      ) : (
        <div className="ph-result-list">
          {results.map((c) => (
            <CardView card={c} key={c.id} />
          ))}
          {drafts.map((c) => (
            <DraftRow c={c} key={c.key} />
          ))}
          {people.map((p) => (
            <HubLink
              key={p.id}
              className="ph-result-person"
              to={{ screen: "pros", section: "level" in p ? "organizers" : "discipline", item: p.id }}
            >
              <Icon name="user" />
              <b dir="ltr">@{p.id}</b>
              <span>پروفایل نمونه</span>
            </HubLink>
          ))}
          {localPerson && (
            <ProfileLink section="public" className="ph-result-person">
              <Icon name="user" />
              {profile.displayName}
              <b dir="ltr">@winext-local</b>
            </ProfileLink>
          )}
          {code && (
            <a className="ph-secondary" href={liveDuelUrl(new URLSearchParams({ room: q.trim() }))}>
              بازکردن دعوت دوئل با این شناسه
            </a>
          )}
          {ready && !showLiveDuels && !results.length && !drafts.length && !people.length && !localPerson && !code && (
            <p className="ph-empty">
              {fav && !q ? "هنوز چالش یا دوئلی به علاقه‌مندی‌ها اضافه نکرده‌اید." : "نتیجه‌ای پیدا نشد."}
            </p>
          )}
        </div>
      )}
      </div>
      <nav className="ph-actions" aria-label="اقدامات پیشرفت">
        <HubLink className="ph-plus" to={{tab,screen:"create"}} aria-label="ایجاد چالش یا دوئل"><Icon name="plus"/></HubLink>
        <HubLink className="ph-pros-link" to={{tab,screen:"pros"}}><Icon name="people"/>حرفه‌ای‌ها</HubLink>
      </nav>
    </div>
  );
}
