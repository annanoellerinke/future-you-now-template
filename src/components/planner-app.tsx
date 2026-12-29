"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { usePlanner } from "@/lib/use-planner";
import { localDate, parseDate, addDays, changeMonth } from "@/lib/domain";
import { displayPalette } from "@/lib/onboarding";
import { DayView, MonthView } from "./calendar-views";
import { GoalsView, ReflectionView } from "./plan-views";
import { VisionView } from "./vision-view";
import { SettingsView } from "./setup-views";
import { Onboarding } from "./onboarding";
import { GuestPlanChoice } from "./guest-plan-choice";
import { CalendarAccount } from "./account-access";
import { PageArrows, type View } from "./planner-ui";

const allowedViews: View[] = [
  "month",
  "day",
  "goals",
  "reflection",
  "vision",
  "settings",
  "setup",
];
const links = [
  ["day", "Today"],
  ["month", "Calendar"],
  ["goals", "Goals"],
  ["reflection", "Reflection"],
  ["vision", "Vision Board"],
  ["settings", "Setup"],
] as const;

function readLocation() {
  const [name, value, goal] = window.location.hash.slice(1).split("/");
  const view = name as View;
  if (!allowedViews.includes(view)) return;
  try {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
    const month = /^\d{4}-\d{2}$/.test(value) ? value : date?.slice(0, 7);
    if (date || month) parseDate(date || month + "-01");
    return {
      view,
      date,
      month,
      goal: view === "goals" && goal ? decodeURIComponent(goal) : undefined,
    };
  } catch {
    return;
  }
}

function Wordmark() {
  return (
    <>
      Future <i>You</i> Now
    </>
  );
}

export default function PlannerApp() {
  const planner = usePlanner();
  const [today, setToday] = useState("");
  const [pinned, setPinned] = useState<string>();
  const [browsing, setBrowsing] = useState<string>();
  const [firstAccount, setFirstAccount] = useState<string>();
  const [goal, setGoal] = useState<string>();
  const [view, setView] = useState<View>("day");
  const more = useRef<HTMLDialogElement>(null);
  const date = pinned || today;
  const month = browsing || date.slice(0, 7);
  const timezone = planner.state.profile.timezone;
  const account = planner.accountKey();

  useEffect(() => {
    const read = () => {
      const l = readLocation();
      if (!l && window.location.hash) return;
      more.current?.close();
      setView(l?.view || "day");
      setGoal(l?.goal);
      if (!l || l.view === "day" || l.date) setPinned(l?.date);
      setBrowsing(l?.view === "day" ? undefined : l?.month);
    };
    if (
      sessionStorage.getItem("fyn-onboarding-auth") ||
      sessionStorage.getItem("fyn-onboarding-return")
    ) {
      sessionStorage.removeItem("fyn-onboarding-return");
      setView("setup");
    } else read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    if (!planner.ready) return;
    const refresh = () => setToday(localDate(new Date(), timezone));
    refresh();
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [timezone, planner.ready]);
  useEffect(() => {
    if (
      planner.ready &&
      !planner.guestPlanChoice &&
      !planner.state.profile.onboarded &&
      view !== "settings" &&
      view !== "setup"
    ) {
      setView("setup");
      window.history.replaceState(null, "", "#setup");
    }
  }, [
    planner.ready,
    planner.guestPlanChoice,
    planner.state.profile.onboarded,
    view,
  ]);
  const open = (next: View, value?: string, id?: string) => {
    more.current?.close();
    setGoal(id);
    setView(next);
    if (next === "day") setPinned(value);
    setBrowsing(next === "day" ? undefined : value);
    window.location.hash =
      next +
      (value ? "/" + value : "") +
      (id ? "/" + encodeURIComponent(id) : "");
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const navigate = (next: View) =>
    open(next, next === "day" ? undefined : month);
  const selectDate = (next: string) => open("day", next);
  const selectMonth = (next: string) => open(view, next, goal);
  const finish = (first: string) => {
    setFirstAccount(account);
    const actualToday = localDate(new Date(), timezone);
    open("day", first > actualToday ? first : undefined);
  };
  const onboarding =
    (!planner.state.profile.onboarded && view !== "settings") ||
    view === "setup";
  if (!planner.ready || !today)
    return (
      <main className="loading-page">
        <p className="brand">
          <Wordmark />
        </p>
        <p role="status">Opening your calendar…</p>
      </main>
    );
  const { accent, red, ink, paper } = displayPalette(
    planner.state.profile.palette,
  );
  const style = {
    "--accent": accent,
    "--red": red,
    "--ink": ink,
    "--paper": paper,
    backgroundColor: paper,
    color: ink,
  } as CSSProperties;
  const link = ([key, label]: (typeof links)[number]) => (
    <button
      key={key}
      type="button"
      className="text-button"
      onClick={() => navigate(key)}
      aria-current={view === key ? "page" : undefined}
    >
      {label}
    </button>
  );
  const needsSave = planner.saveFailed;
  const isSetup = onboarding || planner.guestPlanChoice;
  return (
    <main
      className={
        "planner-sheet" + (isSetup ? " is-onboarding" : " bound-planner")
      }
      style={style}
    >
      <a
        className="skip-link"
        href="#planner-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("planner-content")?.focus();
        }}
      >
        Skip to your calendar
      </a>
      {!isSetup && (
        <>
          <header className="mast">
            <button
              className="brand text-button"
              onClick={() => navigate("day")}
            >
              <Wordmark />
            </button>
            <nav aria-label="Your planner" className="planner-nav">
              {links.slice(0, 5).map(link)}
              <button
                className="text-button"
                type="button"
                aria-haspopup="dialog"
                aria-current={
                  ["settings", "reflection", "vision"].includes(view)
                    ? "true"
                    : undefined
                }
                onClick={() => more.current?.showModal()}
              >
                More
              </button>
            </nav>
            {view === "day" && (
              <PageArrows
                mobile
                unit="day"
                onMove={(n) => selectDate(addDays(date, n))}
              />
            )}
            {view === "month" && (
              <PageArrows
                mobile
                unit="month"
                onMove={(n) => selectMonth(changeMonth(month, n))}
              />
            )}
          </header>
          <dialog
            className="more-menu"
            aria-label="More"
            ref={more}
            onClick={(e) => {
              if (e.target === more.current) more.current.close();
            }}
          >
            <div>
              <div className="menu-top">
                <b>More</b>
                <button
                  className="text-button"
                  onClick={() => more.current?.close()}
                >
                  Close ×
                </button>
              </div>
              {links.slice(3).map(link)}
              <CalendarAccount planner={planner} />
              <div className="save-copy">{planner.saveStatus}</div>
              {planner.canUndo && (
                <button
                  className="text-button"
                  onClick={() => {
                    more.current?.close();
                    planner.undo();
                  }}
                >
                  Undo last change
                </button>
              )}
            </div>
          </dialog>
        </>
      )}
      <div id="planner-content" tabIndex={-1} key={account}>
        {planner.guestPlanChoice ? (
          <GuestPlanChoice
            planner={planner}
            onContinue={(choice) =>
              navigate(choice === "guest" ? "day" : "setup")
            }
          />
        ) : onboarding ? (
          <Onboarding
            onExit={() => navigate("day")}
            planner={planner}
            onFinish={finish}
            onSettings={() => navigate("settings")}
          />
        ) : view === "month" ? (
          <MonthView
            planner={planner}
            month={month}
            setMonth={selectMonth}
            pinned={pinned}
            today={today}
            onDay={selectDate}
            onView={navigate}
          />
        ) : view === "day" ? (
          <DayView
            key={date}
            planner={planner}
            date={date}
            setDate={selectDate}
            today={today}
            onView={navigate}
            onGoal={(id) => open("goals", month, id)}
          />
        ) : view === "goals" ? (
          <GoalsView
            key={goal}
            planner={planner}
            month={month}
            setMonth={selectMonth}
            onView={navigate}
            onDay={selectDate}
            initialGoalId={goal}
            onGoal={(id) => open("goals", month, id)}
          />
        ) : view === "reflection" ? (
          <ReflectionView
            planner={planner}
            month={month}
            setMonth={selectMonth}
            today={today}
            onView={navigate}
            onDay={selectDate}
          />
        ) : view === "vision" ? (
          <VisionView planner={planner} onView={navigate} />
        ) : (
          <SettingsView
            planner={planner}
            onView={navigate}
            onMini={() => navigate("setup")}
          />
        )}
        {firstAccount === account && view === "day" && !isSetup && (
          <aside className="after-start">
            <div className="menu-top">
              <b>Make it yours</b>
              <button
                className="text-button"
                onClick={() => setFirstAccount(undefined)}
              >
                Done
              </button>
            </div>
            <div className="button-row">
              <button
                className="text-button"
                onClick={() => navigate("vision")}
              >
                Add photos
              </button>
              <button
                className="text-button"
                onClick={() => navigate("settings")}
              >
                Change colors
              </button>
              <button className="text-button" onClick={() => navigate("month")}>
                Set an intention
              </button>
              <button className="text-button" onClick={() => navigate("goals")}>
                {planner.state.goals.length
                  ? "Add a milestone"
                  : "Set a goal and milestone"}
              </button>
            </div>
          </aside>
        )}
      </div>
      {(planner.notice || needsSave) && (
        <div className="notice" role="status">
          <span>{planner.notice || planner.saveStatus}</span>
          {needsSave && !planner.conflict && (
            <button className="text-button" onClick={planner.retrySave}>
              Retry save
            </button>
          )}
          {planner.conflict && view !== "settings" && (
            <button
              className="text-button"
              onClick={() => navigate("settings")}
            >
              Setup
            </button>
          )}
          {planner.notice && (
            <button
              className="text-button"
              onClick={planner.clearNotice}
              aria-label="Dismiss message"
            >
              Dismiss
            </button>
          )}
        </div>
      )}
    </main>
  );
}
