import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Icon } from "../components/Icon";
import type { IconName } from "../components/Icon";
import { GrowthPath } from "./GrowthPath";
import { AccountDetails } from "./AccountDetails";
import { InviteFriends } from "./InviteFriends";
import { closeProfile, readProfileScreen, returnToProfileMenu, subscribeProfile } from "./navigation";
import type { ProfileScreen } from "./navigation";
import { DevelopersPreview, SupportPreview } from "./RelatedPanels";
import { useSample } from "./useSample";
import { PublicCard } from "./PublicCard";
import { toPublicProfile } from "./sample";
import "./profile.css";
import "./reference-pages.css";

const titles: Record<ProfileScreen, [string, string, IconName]> = {
  growth: ["مسیر رشدم", "My growth path", "growth"],
  developers: ["توسعه‌دهندگان", "Developers", "people"],
  support: ["پشتیبانی", "Support", "headphones"],
  details: ["اطلاعات حساب", "Account details", "lock"],
  invite: ["دعوت از دوستان", "Invite friends", "people"],
  public: ["پروفایل عمومی", "Public profile", "user"],
  received: ["دعوت آزمایشی وینکست", "WINEXT test invitation", "people"],
  invalid: ["دعوت نامعتبر", "Invalid invitation", "info"],
};

export function ProfileLayer({ embedded = false }: { embedded?: boolean }) {
  const screen = useSyncExternalStore(subscribeProfile, readProfileScreen);
  const account = useSample();
  const dialog = useRef<HTMLDialogElement>(null);
  const incoming = screen === "received" || screen === "invalid";
  const en = !incoming && account.language === "en";
  const title = screen ? titles[screen][en ? 1 : 0] : "";
  useLayoutEffect(() => {
    if (!screen || !dialog.current) return;
    const element = dialog.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.showModal();
    element.scrollTop = 0;
    element.querySelector<HTMLElement>("#person-title")?.focus({ preventScroll: true });
    return () => { if (element.open) element.close(); if (trigger?.isConnected && trigger !== document.body) trigger.focus({ preventScroll: true }); };
  }, [screen]);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const element = dialog.current;
    if (!element || !viewport || !window.matchMedia("(pointer: coarse)").matches) return;
    // On a phone the keyboard can shrink and pan the visual viewport without resizing the page.
    function fitVisibleArea() {
      if (!element || !viewport) return;
      const style = element.style;
      if (Math.abs(viewport.scale - 1) > 0.02) {
        for (const prop of ["--person-view-top", "--person-view-bottom", "--person-view-height"]) style.removeProperty(prop);
        return;
      }
      const top = Math.max(0, viewport.offsetTop);
      style.setProperty("--person-view-top", top + "px");
      style.setProperty("--person-view-height", viewport.height + "px");
      style.setProperty("--person-view-bottom", Math.max(0, document.documentElement.clientHeight - top - viewport.height) + "px");
    }
    fitVisibleArea();
    window.addEventListener("resize", fitVisibleArea);
    viewport.addEventListener("resize", fitVisibleArea);
    viewport.addEventListener("scroll", fitVisibleArea);
    return () => {
      window.removeEventListener("resize", fitVisibleArea);
      viewport.removeEventListener("resize", fitVisibleArea);
      viewport.removeEventListener("scroll", fitVisibleArea);
    };
  }, [screen]);
  useEffect(() => {
    if (!screen) return;
    const previous = document.title;
    document.title = title + " | WINEXT";
    if (!embedded && import.meta.env.PROD && "serviceWorker" in navigator)
      void navigator.serviceWorker.register("./planner-sw.js").catch(() => {});
    return () => { document.title = previous; };
  }, [screen, title, embedded]);
  if (!screen) return null;
  const close = () => closeProfile(embedded);
  return <dialog ref={dialog} className={"person-dialog screen-" + screen} aria-labelledby="person-title" dir={en ? "ltr" : "rtl"} lang={en ? "en" : "fa"}
    onCancel={event => { event.preventDefault(); close(); }} onClick={event => {
      if (event.target !== event.currentTarget) return;
      const r = event.currentTarget.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close();
    }}>
    <div className="person-frame">
      {screen === "growth" || screen === "developers" ? <header className="profile-art-head">
        <button type="button" className="art-back" aria-label={en ? "Close" : "بستن"} onClick={close}><Icon name="left"/></button>
        <h1 id="person-title" tabIndex={-1} aria-label={title}>
          <Icon name={titles[screen][2]}/>
          <span>{screen === "growth" && !en ? <><em>مسیر</em> رشدم</> : title}</span>
        </h1>
        {screen === "growth" && <button type="button" className="art-menu" aria-label={en ? "Profile menu" : "منوی پروفایل"}
          onClick={() => returnToProfileMenu(embedded)}><Icon name="menu"/></button>}
      </header> : <header className="person-head">
        <button type="button" className="person-close" aria-label={en ? "Close" : "بستن"} onClick={close}><Icon name="close"/></button>
        <span className="person-emblem"><Icon name={titles[screen][2]}/></span>
        <h1 id="person-title" tabIndex={-1}>{title}</h1>
        {screen === "details" && <p>{en ? "Test account · saved on this device" : "مدیریت حساب آزمایشی روی این دستگاه"}</p>}
        {screen === "invite" && <p>{en ? "Send your link or invite a friend to scan the code." : "لینک خود را بفرستید یا از دوستتان بخواهید کد را اسکن کند."}</p>}
        {screen === "public" && <p>{en ? "Preview of what others can see" : "پیش‌نمایش آنچه دیگران از شما می‌بینند"}</p>}
      </header>}
      {screen === "growth" ? <GrowthPath en={en}/> :
        screen === "details" ? <AccountDetails account={account}/> :
        screen === "public" ? <PublicCard profile={toPublicProfile(account)} language={account.language}/> :
        screen === "support" ? <SupportPreview en={en}/> :
        screen === "developers" ? <DevelopersPreview en={en}/> :
        screen === "invite" ? <InviteFriends language={account.language} embedded={embedded}/> :
        <div className="invitation-landing"><p>{screen === "received" ? "یک دعوت نمونهٔ وینکست برای شما ارسال شده است. می‌توانید برنامه را بدون ورود بررسی کنید." : "این لینک دعوت کامل نیست. از فرستنده بخواهید دوباره لینک را کپی کند."}</p></div>}
    </div>
  </dialog>;
}
