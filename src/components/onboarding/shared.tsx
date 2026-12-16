"use client";

import type { CSSProperties, ReactNode } from "react";
import type { useOnboarding } from "@/lib/use-onboarding";
import type { Planner } from "../planner-ui";
import type { Photo } from "@/lib/types";

export type OnboardingFlow = ReturnType<typeof useOnboarding>;
export type OnboardingDraft = OnboardingFlow["draft"];
export type DraftHabit = OnboardingDraft["habits"][number];
export type Step = OnboardingDraft["step"];
export const EXERCISE_URL =
  "https://annanoellerinke.substack.com/p/how-to-get-ridiculously-specific";
export const WEEKDAYS = [
  { value: 1, label: "Mon", full: "Monday" },
  { value: 2, label: "Tue", full: "Tuesday" },
  { value: 3, label: "Wed", full: "Wednesday" },
  { value: 4, label: "Thu", full: "Thursday" },
  { value: 5, label: "Fri", full: "Friday" },
  { value: 6, label: "Sat", full: "Saturday" },
  { value: 0, label: "Sun", full: "Sunday" },
];
export function Heading({
  title,
  intro,
  chapter,
}: {
  title: ReactNode;
  intro: string;
  chapter?: string;
}) {
  return (
    <header className="ob-heading">
      {chapter ? <p className="ob-chapter">{chapter}</p> : null}
      <h1 tabIndex={-1}>{title}</h1>
      <p className="ob-intro">{intro}</p>
    </header>
  );
}
export function Optional() {
  return <span className="ob-optional">Optional</span>;
}
export function SmallAlternative({
  habit,
  onChange,
}: {
  habit: DraftHabit;
  onChange: (value: string) => void;
}) {
  return (
    <details
      className="ob-small-alternative"
      open={habit.smallVersion ? true : undefined}
    >
      <summary>
        {habit.smallVersion
          ? "Your smaller goal for busy days"
          : "+ Add a smaller goal for busy days"}
      </summary>
      <div>
        <h4>What could you do when the full habit doesn’t fit?</h4>
        <p>For example, write for 5 minutes instead of 20.</p>
        <label>
          My alternative
          <input
            type="text"
            maxLength={180}
            value={habit.smallVersion || ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder="A smaller action that works for you"
          />
        </label>
        <p className="ob-help">
          We’ll track this as partial progress toward your habit.
        </p>
      </div>
    </details>
  );
}
export function paletteStyle(
  palette: OnboardingDraft["palette"],
): CSSProperties {
  return {
    "--ob-preview-accent": palette.accent,
    "--ob-preview-red": palette.red,
    "--ob-preview-ink": palette.ink,
    "--ob-preview-paper": palette.paper,
  } as CSSProperties;
}
export function DraftPhoto({
  photo,
  planner,
  className = "",
}: {
  photo: Photo;
  planner: Planner;
  className?: string;
}) {
  const src =
    photo.src.startsWith("data:") || photo.src.startsWith("blob:")
      ? photo.src
      : planner.photoUrl(photo);
  const c = photo.crop;
  return (
    <div
      className={`ob-photo ${className}`}
      style={c ? { aspectRatio: `${c.width}/${c.height}` } : undefined}
    >
      {src ? (
        <img
          src={src}
          alt={photo.alt || "Your inspiration image"}
          loading="lazy"
          style={
            c
              ? {
                  position: "absolute",
                  width: `${(c.sourceWidth / c.width) * 100}%`,
                  maxWidth: "none",
                  height: "auto",
                  left: `${(-c.x / c.width) * 100}%`,
                  top: `${(-c.y / c.height) * 100}%`,
                }
              : undefined
          }
        />
      ) : (
        <span className="ob-photo-loading">Loading image…</span>
      )}
    </div>
  );
}
export function ScheduleSummary({ habit }: { habit: DraftHabit }) {
  return (
    <span>
      {!habit.enabled
        ? "Left out for now"
        : habit.frequency === "daily"
          ? "Every day"
          : habit.frequency === "monthly"
            ? `Monthly · day ${habit.monthDay}`
            : habit.frequency === "weekly" && habit.weeklyTarget
              ? `${habit.weeklyTarget} ${habit.weeklyTarget === 1 ? "day" : "days"} per week · you choose the days`
              : habit.frequency === "weekly" && habit.weekdays.length
                ? WEEKDAYS.filter((day) => habit.weekdays.includes(day.value))
                    .map((day) => day.full)
                    .join(", ")
                : "Schedule to confirm"}
    </span>
  );
}
