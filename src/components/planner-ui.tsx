"use client";

import type { ReactNode } from "react";
import type { usePlanner } from "@/lib/use-planner";
import type { Photo } from "@/lib/types";

export type Planner = ReturnType<typeof usePlanner>;
export type View =
  "month" | "day" | "goals" | "reflection" | "vision" | "settings" | "setup";
export const parseDate = (date: string) => new Date(`${date}T12:00:00`);
export const monthLabel = (month: string) =>
  parseDate(`${month}-01`).toLocaleDateString("en-US", { month: "long" });
export const shortDate = (date: string) =>
  parseDate(date).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
  });
export function Circle() {
  return (
    <svg
      preserveAspectRatio="none"
      viewBox="0 0 89 86"
      aria-hidden="true"
      className="today-circle"
    >
      <path d="M69 7C43-1 11 11 7 37C2 66 26 81 51 77C75 74 87 53 82 31C79 17 70 8 56 6" />
      <path d="M61 4C35 0 10 15 8 39C6 64 25 79 49 79C72 77 86 57 84 37" />
    </svg>
  );
}
export function Check() {
  return (
    <svg viewBox="0 0 24 26" aria-hidden="true" className="checkmark">
      <path pathLength="1" d="M2 15Q5 17 8 21Q14 12 22 3" />
    </svg>
  );
}
export function PageArrows({
  unit,
  onMove,
  mobile = false,
}: {
  unit: "day" | "month";
  onMove: (amount: number) => void;
  mobile?: boolean;
}) {
  return (
    <div className={"page-arrows " + (mobile ? "mast-turn" : "page-turn")}>
      {[-1, 1].map((n) => (
        <button
          className="text-button"
          key={n}
          aria-label={(n < 0 ? "Previous " : "Next ") + unit}
          onClick={() => onMove(n)}
        >
          <svg aria-hidden="true" viewBox="0 0 32 18">
            <path
              d="M1 9H30M22 1Q24 6 30 9Q24 12 22 17"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.55"
            />
          </svg>
        </button>
      ))}
    </div>
  );
}
export function PageHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="section-heading">
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h1>{title}</h1>
      {children}
    </header>
  );
}
export function PhotoImage({
  photo,
  src,
  className = "",
  fillFrame = false,
}: {
  photo: Photo;
  src: string;
  className?: string;
  fillFrame?: boolean;
}) {
  const c = photo.crop;
  return (
    <div
      className={`photo ${className}${fillFrame && c && c.height > c.width * 1.48 ? " portrait" : ""}`}
      style={
        c
          ? {
              ...(fillFrame
                ? {
                    width: "max(100cqw, " + (100 * c.width) / c.height + "cqh)",
                  }
                : {}),
              aspectRatio: `${c.width}/${c.height}`,
            }
          : undefined
      }
    >
      {src ? (
        <img
          src={src}
          alt={photo.alt || "Your inspiration photo"}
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
        <span className="photo-loading">Loading photo…</span>
      )}
    </div>
  );
}
export function GoalSelect({
  value,
  onChange,
  planner,
  id = "goal",
}: {
  value?: string;
  onChange: (value: string) => void;
  planner: Planner;
  id?: string;
}) {
  return (
    <select
      id={id}
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">No specific goal</option>
      {planner.state.goals.map((g) => (
        <option key={g.id} value={g.id}>
          {g.title}
        </option>
      ))}
    </select>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty-state">{children}</div>;
}
