"use client";

import { useEffect, useRef } from "react";
import { useOnboarding } from "@/lib/use-onboarding";
import { validateDraftStep } from "@/lib/onboarding";
import type { Planner } from "../planner-ui";
import { SignInButton } from "../account-access";
import { AssetsStep, PathStep, WelcomeStep } from "./intake";
import { DayStep, GoalsStep, HabitsStep, ReviewStep } from "./planning";
import { PhotosStep } from "./personalize";
import { MonthStep, SaveStep } from "./launch";
import type { Step } from "./shared";
import "./onboarding.css";

export function Onboarding({
  planner,
  onFinish,
  onExit,
  onSettings,
}: {
  planner: Planner;
  onFinish: (date: string) => void;
  onExit: () => void;
  onSettings: () => void;
}) {
  const flow = useOnboarding(planner, onFinish);
  const page = useRef<HTMLDivElement>(null);
  const prior = useRef<Step | null>(null);
  const { draft } = flow;
  useEffect(() => {
    if (flow.ready && prior.current !== draft.step) {
      prior.current = draft.step;
      page.current
        ?.querySelector<HTMLElement>("h1")
        ?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [draft.step, flow.ready]);
  const go = (step: Step) => {
    flow.setError("");
    flow.setDraft((d) => {
      d.step = step;
    });
  };
  const back = () => {
    const previous: Record<Step, Step> = {
      welcome: "welcome",
      path: "welcome",
      assets: "welcome",
      day: "welcome",
      goals: "day",
      habits: "goals",
      review: draft.path === "mini" ? "habits" : "assets",
      photos: "save",
      month: "photos",
      save: "review",
    };
    go(previous[draft.step]);
  };
  const next = async () => {
    const errors = validateDraftStep(draft, draft.step);
    if (errors.length) {
      flow.setError(errors.join(" "));
      requestAnimationFrame(() =>
        page.current?.querySelector<HTMLElement>('[role="alert"]')?.focus(),
      );
      return;
    }
    if (draft.step === "save") {
      await flow.finish();
      return;
    }
    const nextStep: Partial<Record<Step, Step>> = {
      assets: "review",
      day: "goals",
      goals: "habits",
      habits: "review",
      review: "save",
      photos: "month",
      month: "save",
    };
    const target = nextStep[draft.step];
    if (target) go(target);
  };
  const nextLabel: Partial<Record<Step, string>> = {
    assets: "review your goals and habits",
    day: "choose your goals",
    goals: "choose realistic habits",
    habits: "review your plan",
    review: "preview your first day and choose where to save",
    photos: "choose your first month",
    month: "choose how to save and track",
  };
  if (!flow.ready)
    return (
      <section className="ob-shell">
        <p className="ob-brand">
          Future <em>You</em> Now
        </p>
        {flow.error ? (
          <div className="ob-storage-error">
            <h1>We couldn’t open your draft.</h1>
            <p className="ob-error" role="alert">
              {flow.error}
            </p>
            <p className="ob-help">
              Browser storage is unavailable. Your existing saved data has not
              been replaced.
            </p>
            <button
              className="ob-button"
              onClick={() => window.location.reload()}
            >
              Reload and try again
            </button>
          </div>
        ) : (
          <p role="status" className="ob-resuming">
            Opening your planning draft…
          </p>
        )}
      </section>
    );
  return (
    <section className="ob-shell" aria-label="Set up your calendar">
      <header className="ob-masthead">
        <p className="ob-brand">
          Future <em>You</em> Now
        </p>
        {planner.state.profile.onboarded ? <button type="button" className="ob-text-button ob-underlined" disabled={!!flow.busy} onClick={onExit}>Back to Today</button> : !planner.user && planner.cloudConfigured ? (
          <SignInButton planner={planner} label="Sign in" disabled={!!flow.busy} />
        ) : null}
      </header>
      <div className={`ob-page ob-step-${draft.step}`} ref={page}>
        {draft.step === "welcome" ? (
          <WelcomeStep flow={flow} planner={planner} onSettings={onSettings} />
        ) : draft.step === "path" ? (
          <PathStep flow={flow} />
        ) : draft.step === "assets" ? (
          <AssetsStep flow={flow} planner={planner} />
        ) : draft.step === "day" ? (
          <DayStep flow={flow} />
        ) : draft.step === "goals" ? (
          <GoalsStep flow={flow} />
        ) : draft.step === "habits" ? (
          <HabitsStep flow={flow} />
        ) : draft.step === "review" ? (
          <ReviewStep flow={flow} />
        ) : draft.step === "photos" ? (
          <PhotosStep flow={flow} planner={planner} />
        ) : draft.step === "month" ? (
          <MonthStep flow={flow} />
        ) : (
          <SaveStep flow={flow} planner={planner} onSettings={onSettings} />
        )}
        {draft.warnings.length && ["assets", "review"].includes(draft.step) ? (
          <div className="ob-import-warnings" role="status">
            <h3>A few things to review</h3>
            <ul>
              {draft.warnings.map((warning, i) => (
                <li key={`${i}-${warning}`}>{warning}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {flow.error && draft.step !== "welcome" ? (
          <p className="ob-error ob-page-error" role="alert" tabIndex={-1}>
            {flow.error}
          </p>
        ) : null}
        {draft.step !== "welcome" ? (
          <>
            <footer className="ob-footer">
              <button
                className="ob-text-button"
                onClick={back}
                disabled={!!flow.busy}
              >
                ← &nbsp;Back
              </button>
              <button
                className="ob-text-button ob-underlined ob-save-later"
                disabled={!!flow.busy}
                onClick={() => void flow.saveLater()}
              >
                Save and finish later
              </button>
              {draft.step !== "path" ? (
                <button
                  className={`ob-button ob-continue${draft.step === "save" && draft.saving === "cloud" && !planner.user ? " ob-continue-signin" : ""}`}
                  disabled={
                    !!flow.busy ||
                    (draft.step === "save" &&
                      draft.saving === "cloud" &&
                      (!planner.cloudConfigured || planner.conflict))
                  }
                  onClick={() => void next()}
                >
                  {flow.busy
                    ? "One moment…"
                    : draft.step === "review"
                      ? "Confirm & continue"
                      : draft.step === "save"
                        ? draft.saving === "cloud" && !planner.user
                          ? "Sign in with GitHub"
                          : "Open my calendar"
                        : "Continue"}
                  <span aria-hidden="true">→</span>
                </button>
              ) : (
                <span />
              )}
            </footer>
            {nextLabel[draft.step] ? (
              <p className="ob-next">Next: {nextLabel[draft.step]}</p>
            ) : draft.step === "save" ? (
              <p className="ob-next">
                {draft.saving === "browser"
                  ? "Using this browser · No sign-in needed"
                  : planner.user
                    ? "Using your private cloud account"
                    : "Free GitHub sign-in · Your draft is saved first"}
              </p>
            ) : null}
            <p className="ob-save-status" role="status">
              {flow.saveStatus}
            </p>
          </>
        ) : null}
      </div>
    </section>
  );
}
export default Onboarding;
