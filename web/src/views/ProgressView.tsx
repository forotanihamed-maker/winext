import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Levels } from "../progress/Levels";
import { AppHeader } from "../components/AppHeader";
import { Dock } from "../components/Dock";
import type { ViewProps } from "../types";
import { Icon } from "../components/Icon";
import { href } from "../lib/preview";
import { openProfileMenu } from "../profile/navigation";
import { getCard } from "../progress/catalog";
import { Browse, CreateMenu } from "../progress/Browse";
import { ChallengeEditor, SessionEditor } from "../progress/ChallengeEditor";
import { ChallengeDay, Intro } from "../progress/ChallengePages";
import { Coach } from "../progress/Coach";
import { FocusDay } from "../progress/FocusDay";
import { DayRecords } from "../progress/GrowthCard";
import { DuelNew, DuelPrepare, DuelSpectator } from "../progress/DuelPages";
import { Membership, Professionals, Product } from "../progress/Professionals";
import { ChallengeHonors } from "../progress/ChallengeHonors";
import { backTo, embedded, useHubRoute, visit } from "../progress/navigation";
import { Hub } from "../progress/context";
import { HubLink, Panel } from "../progress/ui";
import { useProgressData } from "../progress/storage";
import type { Challenge } from "../progress/model";
import "../progress/progress.css";
import "../progress/daily-program.css";
import "../progress/membership.css";

export function ProgressView({ ctx }: ViewProps) {
  const route = useHubRoute(),
    { rows, ready, error } = useProgressData(),
    [message, setMessage] = useState(""),
    timer = useRef(0);
  const notice = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = window.setTimeout(() => setMessage(""), 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const run = useCallback(
    async (job: () => Promise<void>, success?: string) => {
      try {
        await job();
        if (success) notice(success);
        return true;
      } catch (e) {
        notice(
          e instanceof Error && /[\u0600-\u06ff]/.test(e.message)
            ? e.message
            : "ذخیره روی دستگاه ممکن نشد. دسترسی و فضای حافظه را بررسی کنید."
        );
        return false;
      }
    },
    [notice]
  );
  const { screen, item, tab } = route,
    challenge = rows.find((x): x is Challenge => x.key === item && x.type === "challenge");
  const home = embedded() ? "/" : "./",
    full = ["pros", "levels", "day", "coach", "honors", "growth-log", "souvenir", "membership"].includes(screen);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [full, screen, item, route.day, route.section]);
  const fallback = useCallback(() => {
    if (history.state?.winextHub) { history.back(); return; }
    if (screen === "day" && item === "focus") {
      ctx.go(href(route.section === "calm" ? "calm" : "mind"));
      return;
    }
    if (screen === "membership" && route.section === "home") {
      ctx.go(href("home"), true);
      return;
    }
    if (screen === "levels" && route.section === "home") {
      ctx.go(href("home"), true);
      return;
    }
    if (screen === "levels" && ["activities", "goals"].includes(route.section)) {
      ctx.go("?view=" + route.section, true);
      return;
    }
    backTo({ tab });
  }, [ctx, screen, item, route.section, tab]);
  let body;
  if (screen === "pros") body = <Professionals />;
  else if (screen === "levels") body = null;
  else if (screen === "honors" && !item) body = <ChallengeHonors scope="personal" />;
  else if (screen === "membership") body = <Membership onBack={fallback} />;
  else if (item === "focus" && ["day","souvenir","growth-log"].includes(screen)) body = <FocusDay key={route.section + ":" + route.day} />;
  else if (["day","coach","honors","souvenir","growth-log"].includes(screen)) {
    const knownSample = item === "morning" || item === "domino";
    if (!knownSample && !ready) body = <p role="status">{error || "در حال خواندن چالش…"}</p>;
    else if (!knownSample && !challenge) body = <p className="ph-empty">این چالش روی این دستگاه پیدا نشد.</p>;
    else
      body =
        screen !== "coach" ? (
          <ChallengeDay key={item + ":" + route.day} challenge={challenge} />
        ) : (
          <Coach key={item} challenge={challenge} />
        );
  } else body = <Browse />;
  let dialog;
  if (screen === "private" || screen === "public" || screen === "session") {
    const mode = screen === "private" ? "private" : "public";
    dialog =
      challenge?.mode === mode ? (
        screen === "session" ? (
          <SessionEditor key={item + ":" + route.day} challenge={challenge} />
        ) : (
          <ChallengeEditor key={item} challenge={challenge} />
        )
      ) : (
        <Panel title="چالش">
          <p>{error || (!ready ? "در حال خواندن چالش…" : "این پیش‌نویس روی این دستگاه پیدا نشد.")}</p>
        </Panel>
      );
  } else if (screen === "create") dialog = <CreateMenu />;
  else if (screen === "intro") dialog = <Intro key={item} />;
  else if (screen === "duel-new")
    dialog = ready ? (
      <DuelNew />
    ) : (
      <Panel title="ایجاد دوئل">
        <p>{error || "در حال خواندن پیش‌نویس…"}</p>
      </Panel>
    );
  else if (["prepare","match","history","discuss"].includes(screen) && !getCard(item)?.duel) dialog=<Panel title="دوئل"><p>دوئل پیدا نشد.</p></Panel>;
  else if (screen === "prepare" && route.section==="draft" || ["prepare","match","history","discuss"].includes(screen) && !getCard(item)?.duel?.guest)
    dialog =
      route.section === "draft" && !ready ? (
        <Panel title="آماده‌سازی دوئل">
          <p>{error || "در حال خواندن پیش‌نویس…"}</p>
        </Panel>
      ) : (
        <DuelPrepare key={item} />
      );
  else if (screen === "prepare" || screen === "match" || screen === "history" || screen === "discuss")
    dialog = <DuelSpectator key={item} />;
  else if (screen === "product") dialog = <Product />;
  else if (screen === "souvenir" || screen === "growth-log") dialog = <DayRecords />;
  return (
    <Hub.Provider value={{ route, rows, ready, notice, run }}>
      <main dir="rtl" className="ph-root" data-primary={screen === "browse" || screen==="favorites" || undefined}>
        <div className="ph-wrap" data-screen={screen === "souvenir" || screen === "growth-log" ? "day" : screen}>
          {screen === "levels" ? <Levels ctx={ctx} close={fallback}/> : screen === "honors" || screen === "coach" ? null : !full ? (
            <AppHeader ctx={ctx} levelsHref={"?view=progress&screen=levels&tab=" + tab}/>
          ) : <header className="ph-head" dir="ltr">
            <button
              type="button"
              className="ph-head-icon"
              aria-label={screen === "day" && item !== "focus" ? "افتخارات و عملکرد" : "منوی پروفایل"}
              onClick={screen === "day" && item !== "focus" ? () => visit({ ...route, screen: "honors" }) : openProfileMenu}
            >
              <Icon name="menu" />
            </button>
            <a className="ph-brand" href={home} aria-label="خانهٔ وینکست" lang="en">
              WIN<span>EXT</span>
              <small>.app</small>
            </a>
            {screen !== "membership" ? (
              <button type="button" className="ph-head-icon ph-rank" aria-label="بازگشت" onClick={fallback}>
                <Icon name="left" />
              </button>
            ) : (
              <HubLink className="ph-head-icon ph-rank" to={{ tab, screen: "levels" }} aria-label="سطح‌ها" aria-expanded={false}>
                <Icon name="rank" />
              </HubLink>
            )}
          </header>}
          <h1 className="sr-only">پیشرفت</h1>
          {error && (
            <p role="alert" className="ph-error">
              {error}
            </p>
          )}
          {body}
          {dialog}
          {message &&
            createPortal(
              <div role="status" className="ph-toast">
                {message}
              </div>,
              document.querySelector(".ph-dialog[open]") ?? document.body
            )}
          {(screen === "browse" || screen==="favorites" || screen === "membership") && <Dock view="progress" link={ctx.link}/>}
        </div>
      </main>
    </Hub.Provider>
  );
}
