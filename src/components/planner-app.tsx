"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { usePlanner } from "@/lib/use-planner";
import { localDate, parseDate as validateDate } from "@/lib/domain";
import { DayView, MonthView } from "./calendar-views";
import { GoalsView, ReflectionView } from "./plan-views";
import { VisionView } from "./vision-view";
import { SettingsView } from "./setup-views";
import { Onboarding } from "./onboarding";
import { GuestPlanChoice } from "./guest-plan-choice";
import { CalendarAccount } from "./account-access";
import type { View } from "./planner-ui";

const allowedViews: View[] = [
  "month",
  "day",
  "goals",
  "reflection",
  "vision",
  "settings",
  "setup",
];
function readLocation() {
  if (typeof window === "undefined") return null;
  const [view, value] = window.location.hash.slice(1).split("/");
  if (!allowedViews.includes(view as View)) return null;
  try {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
      validateDate(value);
      return { view: view as View, date: value, month: undefined };
    }
    if (/^\d{4}-\d{2}$/.test(value || "")) {
      validateDate(`${value}-01`);
      return { view: view as View, date: undefined, month: value };
    }
    return { view: view as View, date: undefined, month: undefined };
  } catch {
    return null;
  }
}

export default function PlannerApp() {
  const planner = usePlanner();
  const [today, setToday] = useState("");
  const [date, setDate] = useState("");
  const [month, setMonth] = useState("");
  const [view, setView] = useState<View>("month");
  useEffect(() => {
    const now = localDate();
    const location = readLocation();
    setToday(now);
    setDate(location?.date || now);
    setMonth(location?.month || location?.date?.slice(0, 7) || now.slice(0, 7));
    if (sessionStorage.getItem("fyn-onboarding-auth") || sessionStorage.getItem("fyn-onboarding-return")) {
      sessionStorage.removeItem("fyn-onboarding-return");
      setView("setup");
    }
    else if (location) setView(location.view);
    const navigation = () => {
      const l = readLocation();
      if (l) {
        setView(l.view);
        if (l.date) {
          setDate(l.date);
          setMonth(l.date.slice(0, 7));
        }
        if (l.month) setMonth(l.month);
      }
    };
    window.addEventListener("hashchange", navigation);
    return () => {
      window.removeEventListener("hashchange", navigation);
    };
  }, []);
  useEffect(() => {
    const timezone = planner.state.profile.timezone;
    const refresh = () => setToday(localDate(new Date(), timezone));
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [planner.state.profile.timezone]);
  useEffect(() => {
    if (planner.ready && !planner.guestPlanChoice && !planner.state.profile.onboarded && view !== "settings" && view !== "setup") {
      setView("setup");
      window.location.hash = "setup";
    }
  }, [planner.ready, planner.guestPlanChoice, planner.state.profile.onboarded, view]);
  const finishOnboarding = (firstMonth: string) => {
    setMonth(firstMonth);
    setDate(`${firstMonth}-01`);
    setView("month");
    window.location.hash = `month/${firstMonth}`;
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const navigate = (next: View) => {
    setView(next);
    window.location.hash = `${next}/${next === "day" ? date : month}`;
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const selectDate = (next: string) => {
    setDate(next);
    setMonth(next.slice(0, 7));
    setView("day");
    window.location.hash = `day/${next}`;
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const selectMonth = (next: string) => {
    setMonth(next);
    window.location.hash = `${view}/${next}`;
  };
  const onboarding =
    (!planner.state.profile.onboarded && view !== "settings") ||
    view === "setup";
  if (!planner.ready || !today)
    return (
      <main className="loading-page">
        <p className="brand">Future You Now</p>
        <p role="status">Opening your calendar…</p>
      </main>
    );
  return (
    <main className={`planner-sheet${onboarding || planner.guestPlanChoice ? " is-onboarding" : ""}`} style={planner.state.profile.palette ? ({
      "--blue": planner.state.profile.palette.accent,
      "--red": planner.state.profile.palette.red,
      "--ink": planner.state.profile.palette.ink,
      "--paper": planner.state.profile.palette.paper,
      background: planner.state.profile.palette.paper,
      color: planner.state.profile.palette.ink,
    } as CSSProperties) : undefined}>
      <a className="skip-link" href="#planner-content">
        Skip to your calendar
      </a>
      {!onboarding && !planner.guestPlanChoice ? <header className="app-header">
        <button className="brand text-button" onClick={() => navigate("month")}>
          Future You Now
        </button>
        <div className="app-header-actions">
          <CalendarAccount planner={planner} />
          <button
            className="text-button setup-link"
            onClick={() => navigate("settings")}
          >
            Setup
          </button>
        </div>
      </header> : null}
      <div id="planner-content" tabIndex={-1}>
        {planner.guestPlanChoice ? (
          <GuestPlanChoice key={planner.accountKey()} planner={planner} onContinue={choice => navigate(choice === "guest" ? "month" : "setup")} />
        ) : onboarding ? (
          <Onboarding
            planner={planner}
            onFinish={finishOnboarding}
            onSettings={() => navigate("settings")}
          />
        ) : view === "month" ? (
          <MonthView
            planner={planner}
            month={month}
            setMonth={selectMonth}
            today={today}
            onDay={selectDate}
            onView={navigate}
          />
        ) : view === "day" ? (
          <DayView
            planner={planner}
            date={date}
            setDate={selectDate}
            today={today}
            onView={navigate}
          />
        ) : view === "goals" ? (
          <GoalsView planner={planner} month={month} onView={navigate} />
        ) : view === "reflection" ? (
          <ReflectionView
            planner={planner}
            month={month}
            setMonth={selectMonth}
            today={today}
            onView={navigate}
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
      </div>
      {planner.notice ? (
        <div className="notice" role="status">
          <span>{planner.notice}</span>
          <button
            className="text-button"
            onClick={planner.clearNotice}
            aria-label="Dismiss message"
          >
            Dismiss
          </button>
        </div>
      ) : null}
      {!onboarding && !planner.guestPlanChoice ? (
        <footer className="app-footer">
          <span role="status">{planner.saveStatus}</span>
          {planner.canUndo ? (
            <button className="text-button" onClick={planner.undo}>
              Undo last change
            </button>
          ) : null}
        </footer>
      ) : null}
    </main>
  );
}
