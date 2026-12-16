"use client";

import type { Planner } from "./planner-ui";

export function SignInButton({
  planner,
  label = "Sign in",
  disabled = false,
}: {
  planner: Planner;
  label?: string;
  disabled?: boolean;
}) {
  if (planner.user || !planner.cloudConfigured) return null;
  return (
    <button
      type="button"
      className="sign-in-button"
      disabled={disabled || planner.signingIn}
      aria-busy={planner.signingIn}
      onClick={() => void planner.signIn()}
    >
      {planner.signingIn ? "Opening sign-in…" : label}
    </button>
  );
}

export function CalendarAccount({ planner }: { planner: Planner }) {
  const username = planner.user?.user_metadata?.user_name;
  const identity = typeof username === "string" && username
    ? `@${username}`
    : planner.user?.email || "Signed in";
  return (
    <div className="calendar-account" role="group" aria-label="Calendar account">
      <div className="calendar-account-copy">
        <span className="calendar-account-label">
          {planner.user ? "Cloud account" : "This browser only"}
        </span>
        <span className="calendar-account-detail" title={planner.user ? identity : undefined}>
          {planner.user ? identity : planner.cloudConfigured
            ? "Sign in to open a saved calendar."
            : "No account needed."}
        </span>
      </div>
      <SignInButton planner={planner} />
    </div>
  );
}
