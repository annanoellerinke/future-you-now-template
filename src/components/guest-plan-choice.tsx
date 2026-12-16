"use client";

import { useEffect, useRef, useState } from "react";
import type { GuestPlanChoice as Choice } from "@/lib/guest-plan";
import type { Planner } from "./planner-ui";
import { Heading } from "./onboarding/shared";
import "./onboarding/onboarding.css";

export function GuestPlanChoice({ planner, onContinue }: { planner: Planner; onContinue: (choice: Choice) => void }) {
  const [busy, setBusy] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => { page.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true }); }, []);
  const choose = async (choice: Choice) => {
    setBusy(true);
    try { if (await planner.chooseGuestPlan(choice)) onContinue(choice); }
    finally { setBusy(false); }
  };
  return (
    <section className="ob-shell" aria-label="Choose your account's plan">
      <header className="ob-masthead">
        <div>
          <p className="ob-brand">Future <em>You</em> Now</p>
          <p className="ob-byline">by Anna Noelle Rinke</p>
        </div>
        <p className="ob-step">Your account</p>
      </header>
      <div className="ob-page" ref={page} aria-busy={busy}>
        <Heading title="Make this calendar yours." intro="This browser already has a plan. Choose how you’d like to begin your new account." />
        <div className="ob-path-grid">
          <section className="ob-path-card">
            <h2>A fresh start</h2>
            <p>Create your own goals, habits, and photos. Choose this if the browser’s plan belongs to someone else.</p>
            <button type="button" className="ob-button" disabled={busy} onClick={() => void choose("fresh")}>Start a new plan <span aria-hidden="true">→</span></button>
          </section>
          <section className="ob-path-card">
            <h2>Bring your plan with you</h2>
            <p>If you created the plan in this browser, copy it into your account and save it across devices.</p>
            <button type="button" className="ob-button" disabled={busy} onClick={() => void choose("guest")}>Use this browser’s plan <span aria-hidden="true">→</span></button>
          </section>
        </div>
        <p className="ob-help">No browser plan or photos will be uploaded until you choose to copy them. The original stays saved in this browser either way.</p>
        <footer className="ob-footer">
          <button type="button" className="ob-text-button" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await planner.signOut(); } finally { setBusy(false); }
          }}>Sign out</button>
          {busy ? <span role="status" className="ob-help">Saving your choice…</span> : null}
        </footer>
      </div>
    </section>
  );
}
