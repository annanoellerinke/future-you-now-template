"use client";
import { useEffect, useRef, useState } from "react";
import {
  defaultPalette,
  displayPalette,
  paletteErrors,
  type Palette,
} from "@/lib/onboarding";
import { notionTrackerId } from "@/lib/notion-tracker";
import { matchesNotionTracker } from "@/lib/notion-tracker";
import { PageHeading, type Planner, type View } from "./planner-ui";
import "./settings-palette.css";

const paletteFields: Array<{ key: keyof Palette; label: string }> = [
  { key: "accent", label: "Primary color" },
  { key: "paper", label: "Paper" },
  { key: "red", label: "Checks and date accents" },
  { key: "ink", label: "Body text" },
];
const isHexColor = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

function PaletteSettings({
  planner,
  busy,
}: {
  planner: Planner;
  busy: boolean;
}) {
  const saved = displayPalette(planner.state.profile.palette);
  const { accent, paper, red, ink } = saved;
  const [palette, setPalette] = useState<Palette>(() => ({ ...saved }));
  const [errors, setErrors] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  // A newly imported or loaded plan supplies its own saved colors.
  useEffect(() => {
    setPalette({ accent, paper, red, ink });
    setErrors([]);
  }, [accent, paper, red, ink]);
  const changed = paletteFields.some(
    ({ key }) => palette[key].toLowerCase() !== saved[key].toLowerCase(),
  );
  const preview = paletteErrors(palette).length ? saved : palette;
  const changeColor = (key: keyof Palette, value: string) => {
    setPalette((current) => ({ ...current, [key]: value }));
    setErrors([]);
    setStatus("");
  };
  return (
    <section
      className="plan-section settings-palette"
      aria-labelledby="settings-palette-title"
    >
      <h2 id="settings-palette-title">Your colors</h2>
      <p>
        Choose one primary color, then adjust the paper, today’s circle, and
        body text. Apply your changes when you’re ready.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const issues = paletteErrors(palette);
          setErrors(issues);
          setStatus("");
          if (issues.length) return;
          planner.update((draft) => {
            draft.profile.palette = { ...palette };
          });
          setStatus("Colors applied to your calendar.");
        }}
      >
        <div className="settings-palette-layout">
          <div className="settings-palette-fields">
            {paletteFields.map(({ key, label }) => (
              <fieldset key={key} className="settings-palette-field">
                <legend>{label}</legend>
                <div className="settings-palette-inputs">
                  <input
                    type="color"
                    aria-label={`Choose ${label.toLowerCase()}`}
                    value={isHexColor(palette[key]) ? palette[key] : saved[key]}
                    onChange={(event) => changeColor(key, event.target.value)}
                  />
                  <input
                    type="text"
                    aria-label={`${label} hex color`}
                    aria-invalid={errors.length > 0 || undefined}
                    aria-describedby={
                      errors.length ? "settings-palette-errors" : undefined
                    }
                    value={palette[key]}
                    maxLength={7}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(event) => changeColor(key, event.target.value)}
                  />
                </div>
              </fieldset>
            ))}
          </div>
          <div
            className="settings-palette-preview"
            style={{
              backgroundColor: preview.paper,
              color: preview.ink,
              borderColor: preview.accent,
            }}
            aria-label="Calendar color preview"
          >
            <p
              className="settings-palette-preview-label"
              style={{ color: preview.accent }}
            >
              Preview
            </p>
            <h3 style={{ color: preview.accent }}>Your calendar</h3>
            <span
              className="settings-palette-circle"
              style={{ color: preview.red, borderColor: preview.red }}
            >
              15
            </span>
            <p>Your goals, habits, and everyday moments.</p>
          </div>
        </div>
        <p className="fine-print">
          Text colors need enough contrast against the paper to stay readable.
        </p>
        {errors.length ? (
          <div id="settings-palette-errors" className="error-text" role="alert">
            {errors.map((issue) => (
              <p key={issue}>{issue}</p>
            ))}
          </div>
        ) : null}
        <div className="button-row">
          <button
            className="outline-button"
            type="submit"
            disabled={busy || !changed}
          >
            Apply colors
          </button>
          <button
            className="text-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setPalette({ ...defaultPalette });
              setErrors([]);
              setStatus(
                paletteFields.every(
                  ({ key }) =>
                    saved[key].toLowerCase() ===
                    defaultPalette[key].toLowerCase(),
                )
                  ? "Your calendar already uses the default colors."
                  : "Default colors selected. Choose Apply colors to save them.",
              );
            }}
          >
            Reset to defaults
          </button>
        </div>
        {status ? (
          <p className="fine-print settings-palette-status" role="status">
            {status}
          </p>
        ) : null}
      </form>
    </section>
  );
}

export function SettingsView({
  planner,
  onView,
  onMini,
}: {
  planner: Planner;
  onView: (view: View) => void;
  onMini: () => void;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const trackerRows = Object.values(planner.state.occurrences).filter(
    (row) =>
      row.notionPageId && matchesNotionTracker(planner.notionTrackerLink, row),
  );
  const synced = trackerRows.filter(
    (row) => row.notionSync === "synced",
  ).length;
  const savedNotionLink = planner.state.profile.referenceLinks?.notion || "";
  const [notionLink, setNotionLink] = useState(savedNotionLink);
  const [notionLinkStatus, setNotionLinkStatus] = useState("");
  useEffect(() => {
    setNotionLink(savedNotionLink);
  }, [savedNotionLink, planner.user?.id]);
  useEffect(() => {
    setNotionLinkStatus("");
  }, [planner.user?.id]);
  const notionLinkChanged = notionLink.trim() !== savedNotionLink;
  const canUseNotion =
    !!planner.notionTrackerLink &&
    !notionLinkChanged &&
    !!planner.user &&
    planner.cloudConfigured;
  const upload = useRef<HTMLInputElement>(null);
  const run = async (label: string, task: () => Promise<unknown>) => {
    setBusy(label);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="standard-page settings-page">
      <PageHeading eyebrow="Keep it personal" title="Your Setup" />
      <p className="settings-intro">
        {process.env.NEXT_PUBLIC_LOCAL_REVIEW === "1"
          ? "Use your calendar in this browser while you review your setup."
          : "Use your calendar here, or connect a free account to bring it with you."}
      </p>
      {error ? (
        <p role="alert" className="error-text">
          {error}
        </p>
      ) : null}
      <details className="setup-group" open={planner.conflict || undefined}>
        <summary>
          Saving{" "}
          <span>{planner.user ? "Cloud and device" : "This browser"}</span>
        </summary>
        <section className="plan-section">
          <div className="section-title-row">
            <h2>Save & bring it with you</h2>
            <span className="connection-label">
              {planner.user ? "Cloud connected" : "This browser"}
            </span>
          </div>
          <p>
            {planner.user
              ? "Your plan and photos are private to your sign-in."
              : process.env.NEXT_PUBLIC_LOCAL_REVIEW === "1"
                ? "Your plan is saved in this browser. Export a copy to keep a backup."
                : "Your plan is saved in this browser. Export a copy to keep a backup, or sign in for cloud saving across devices."}
          </p>
          {planner.cloudConfigured ? (
            <div className="button-row">
              {planner.user ? (
                <>
                  <button
                    className="outline-button"
                    disabled={!!busy}
                    onClick={() => void run("Saving", planner.sync)}
                  >
                    Save to cloud
                  </button>
                  <button
                    className="text-button"
                    disabled={!!busy}
                    onClick={() => void run("Signing out", planner.signOut)}
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <button
                  className="outline-button"
                  disabled={!!busy}
                  onClick={() => void run("Signing in", planner.signIn)}
                >
                  Sign in with GitHub · free
                </button>
              )}
            </div>
          ) : (
            <p className="fine-print">
              {process.env.NEXT_PUBLIC_LOCAL_REVIEW === "1"
                ? "Cloud saving is disabled for this local review."
                : "Cloud saving hasn’t been configured for this copy yet. The free setup guide below walks you through it."}
            </p>
          )}
          {planner.conflict ? (
            <div className="conflict-panel" role="alert">
              <h3>Another device saved a newer copy.</h3>
              <p>
                Your changes here are safe in this browser. Export them first,
                then load the cloud copy to continue.
              </p>
              <div className="button-row">
                <button
                  className="outline-button"
                  disabled={!!busy}
                  onClick={() => void run("Exporting", planner.exportData)}
                >
                  Export this copy
                </button>
                <button
                  className="outline-button"
                  disabled={!!busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Replace this browser’s current plan with the cloud copy? Export first to keep your changes.",
                      )
                    )
                      void run("Loading cloud copy", planner.loadCloud);
                  }}
                >
                  Load cloud copy
                </button>
              </div>
            </div>
          ) : null}
          <p className="fine-print">{planner.saveStatus}</p>
        </section>
        <section className="plan-section">
          <h2>Your backup</h2>
          <p>
            Keep a downloadable copy of your goals, history, notes, and uploaded
            images.
          </p>
          <div className="button-row">
            <button
              className="outline-button"
              disabled={!!busy}
              onClick={() => void run("Exporting", planner.exportData)}
            >
              Export my plan
            </button>
            <button
              className="outline-button"
              disabled={!!busy}
              onClick={() => upload.current?.click()}
            >
              Import a saved plan
            </button>
            <input
              className="visually-hidden"
              ref={upload}
              tabIndex={-1}
              type="file"
              accept="application/json,.json"
              aria-label="Import saved planner file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (
                  file &&
                  window.confirm(
                    "Import this plan? Export your current plan first if you want to keep a copy.",
                  )
                )
                  void run("Importing", () => planner.importData(file));
                e.target.value = "";
              }}
            />
          </div>
        </section>
      </details>
      <details className="setup-group">
        <summary>
          Appearance <span>Colors and photos</span>
        </summary>
        <section className="plan-section">
          <h2>Your calendar</h2>
          <div className="form-columns">
            <label>
              Your name
              <input
                maxLength={60}
                value={planner.state.profile.name}
                onChange={(e) =>
                  planner.update((d) => {
                    d.profile.name = e.target.value;
                  })
                }
              />
            </label>
            <label>
              Photos per day
              <select
                value={planner.state.profile.photoCount}
                onChange={(e) =>
                  planner.update((d) => {
                    d.profile.photoCount = Number(e.target.value) as 2 | 3 | 4;
                  })
                }
              >
                <option value={2}>2 photos</option>
                <option value={3}>3 photos</option>
                <option value={4}>4 photos</option>
              </select>
              <span className="fine-print">
                Applies to new daily selections. Existing days keep their
                photos.
              </span>
            </label>
          </div>
        </section>
        <PaletteSettings
          key={planner.accountKey()}
          planner={planner}
          busy={!!busy}
        />
        <button className="text-button" onClick={() => onView("vision")}>
          Organize your photos →
        </button>
      </details>
      <details className="setup-group">
        <summary>
          Connections <span>Notion and Pinterest</span>
        </summary>
        <section className="plan-section">
          <div className="section-title-row">
            <h2>
              Notion <span className="optional">optional</span>
            </h2>
            <span className="connection-label">
              {planner.connections.notion
                ? planner.notionTrackerLink
                  ? "Connected"
                  : "Connected · paused"
                : planner.notionTrackerLink
                  ? "Linked · not authorized"
                  : "Not linked"}
            </span>
          </div>
          {planner.notionTrackerLink && (
            <p className="fine-print">
              {trackerRows.length} imported · {synced} last synced ·{" "}
              {trackerRows.filter((row) => row.notionSync === "pending").length}{" "}
              pending ·{" "}
              {trackerRows.filter((row) => row.notionSync === "error").length}{" "}
              need retry
            </p>
          )}
          <p>
            Notion is used only when you supply a tracker link and authorize a
            connection. Checking an imported task updates that exact task in
            your linked tracker.
          </p>
          <form
            className="inline-form"
            onSubmit={(event) => {
              event.preventDefault();
              setError("");
              setNotionLinkStatus("");
              const value = notionLink.trim();
              if (value && !notionTrackerId(value)) {
                setError(
                  "Use the full https link to your Notion tracker page or database.",
                );
                return;
              }
              if (planner.setNotionTrackerLink(value)) {
                setNotionLink(value);
                setNotionLinkStatus(
                  value
                    ? "Tracker link saved. Only tasks imported from this tracker can sync."
                    : "Tracker link removed. Notion syncing is paused.",
                );
              }
            }}
          >
            <label>
              Notion tracker link
              <input
                type="url"
                maxLength={2000}
                value={notionLink}
                onChange={(event) => {
                  setNotionLink(event.target.value);
                  setNotionLinkStatus("");
                }}
                placeholder="https://www.notion.so/…"
              />
            </label>
            <button
              className="outline-button"
              type="submit"
              disabled={!!busy || !notionLinkChanged}
            >
              Save tracker link
            </button>
          </form>
          {savedNotionLink ? (
            <button
              className="text-button"
              disabled={!!busy}
              onClick={() => {
                setError("");
                if (planner.setNotionTrackerLink("")) {
                  setNotionLink("");
                  setNotionLinkStatus(
                    "Tracker link removed. Notion syncing is paused.",
                  );
                }
              }}
            >
              Remove tracker link
            </button>
          ) : null}
          {notionLinkStatus ? (
            <p className="fine-print" role="status">
              {notionLinkStatus}
            </p>
          ) : null}
          {notionLinkChanged ? (
            <p className="fine-print">
              Save your link changes before connecting or importing.
            </p>
          ) : null}
          {planner.connections.notion ? (
            <>
              <div className="button-row">
                <button
                  className="outline-button"
                  disabled={!!busy || !canUseNotion}
                  onClick={() =>
                    void run("Importing Notion", () => planner.importNotion())
                  }
                >
                  Import linked tracker
                </button>
                <button
                  className="text-button"
                  disabled={!!busy || !canUseNotion}
                  onClick={() =>
                    void run("Retrying Notion", planner.syncNotion)
                  }
                >
                  Retry pending updates
                </button>
                <button
                  className="text-button"
                  disabled={!!busy}
                  onClick={() =>
                    void run("Disconnecting", () =>
                      planner.disconnect("notion"),
                    )
                  }
                >
                  Disconnect Notion
                </button>
              </div>
            </>
          ) : (
            <button
              className="outline-button"
              disabled={!!busy || !canUseNotion}
              onClick={() =>
                void run("Connecting Notion", () => planner.connect("notion"))
              }
            >
              Connect Notion
            </button>
          )}
          {!planner.notionTrackerLink ? (
            <p className="fine-print">
              Add your tracker link to enable Notion. Your calendar works
              without it.
            </p>
          ) : process.env.NEXT_PUBLIC_LOCAL_REVIEW === "1" ? (
            <p className="fine-print">
              Connections are disabled for this local review.
            </p>
          ) : !planner.user ? (
            <p className="fine-print">
              Sign in to cloud saving first to keep your connection private.
            </p>
          ) : null}
        </section>
        <section className="plan-section">
          <div className="section-title-row">
            <h2>
              Pinterest <span className="optional">optional</span>
            </h2>
            <span className="connection-label">
              {planner.connections.pinterest
                ? "Authorized"
                : planner.state.profile.referenceLinks?.pinterest
                  ? "Reference link only"
                  : "Not connected"}
            </span>
          </div>
          {planner.state.profile.referenceLinks?.pinterest && (
            <p>
              <a
                href={planner.state.profile.referenceLinks.pinterest}
                target="_blank"
                rel="noreferrer"
              >
                Saved Pinterest reference ↗
              </a>
            </p>
          )}
          <p>
            See an authorized board in your Vision Board, refreshing as you
            return. Direct uploads are always available.
          </p>
          <button
            className="outline-button"
            disabled={!!busy || !planner.user}
            onClick={() =>
              void run("Updating Pinterest", () =>
                planner.connections.pinterest
                  ? planner.disconnect("pinterest")
                  : planner.connect("pinterest"),
              )
            }
          >
            {planner.connections.pinterest
              ? "Disconnect Pinterest"
              : "Connect Pinterest"}
          </button>
          <p className="fine-print">
            This optional connection needs approved Pinterest developer access
            for the app. The free setup guide explains the steps and
            alternatives.
          </p>
        </section>
      </details>
      <details className="setup-group">
        <summary>
          Make a copy <span>Setup guide</span>
        </summary>
        <section className="plan-section">
          <h2>Make your own copy</h2>
          <p>
            The setup prompt guides you through the free accounts one at a time,
            starting with the accounts you already have. No paid AI API is
            needed to use the calendar.
          </p>
          <div className="button-row">
            <a className="outline-button" href="/setup-guide.md" download>
              Get the free setup prompt
            </a>
          </div>
          <p className="fine-print">
            Free plans have usage limits. Hosting eligibility and provider terms
            are checked during setup; paid plans and trials are not selected
            automatically.
          </p>
        </section>
      </details>
      <button className="text-button revisit" onClick={onMini}>
        Revisit the planning exercise →
      </button>
      {busy ? (
        <p role="status" className="working-status">
          {busy}…
        </p>
      ) : null}
    </div>
  );
}
