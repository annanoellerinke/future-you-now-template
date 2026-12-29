"use client";

import { useEffect, useRef, useState } from "react";
import type { Photo } from "@/lib/types";
import { defaultPalette, onboardingPreview, paletteErrors } from "@/lib/onboarding";
import { parseDate } from "@/lib/domain";
import {
  DraftPhoto,
  Heading,
  paletteStyle,
  type OnboardingFlow,
} from "./shared";
import type { Planner } from "../planner-ui";

type Crop = NonNullable<Photo["crop"]>;
function CropPhotoDialog({
  photo,
  flow,
  planner,
  onClose,
}: {
  photo: Photo;
  flow: OnboardingFlow;
  planner: Planner;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [crop, setCrop] = useState<Crop | undefined>(photo.crop);
  const [goalId, setGoalId] = useState(photo.goalId || "");
  const [alt, setAlt] = useState(photo.alt || "");
  const [favorite, setFavorite] = useState(photo.favorite);
  const [ratio, setRatio] = useState("original");
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
    const image = new Image();
    image.onload = () => {
      if (photo.crop) {
        setCrop(photo.crop);
        setRatio("custom");
      } else
        setCrop({
          x: 0,
          y: 0,
          width: image.naturalWidth,
          height: image.naturalHeight,
          sourceWidth: image.naturalWidth,
          sourceHeight: image.naturalHeight,
        });
    };
    image.onerror = () =>
      setError(
        "This image could not be opened. Try uploading the original again.",
      );
    image.src = photo.src.startsWith("data:")
      ? photo.src
      : planner.photoUrl(photo);
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [photo.id, photo.src]);
  const size = (aspect: string, scale: number) => {
    if (!crop) return;
    const desired =
      aspect === "square"
        ? 1
        : aspect === "portrait"
          ? 4 / 5
          : aspect === "landscape"
            ? 5 / 4
            : aspect === "custom"
              ? crop.width / crop.height
              : crop.sourceWidth / crop.sourceHeight;
    const maxW = Math.min(crop.sourceWidth, crop.sourceHeight * desired);
    const width = maxW / scale,
      height = width / desired;
    setCrop({
      ...crop,
      width,
      height,
      x: Math.max(
        0,
        Math.min(crop.sourceWidth - width, crop.x + (crop.width - width) / 2),
      ),
      y: Math.max(
        0,
        Math.min(
          crop.sourceHeight - height,
          crop.y + (crop.height - height) / 2,
        ),
      ),
    });
  };
  const edited = { ...photo, crop };
  return (
    <dialog
      className="ob-dialog"
      ref={dialog}
      onClose={onClose}
      onCancel={onClose}
    >
      <div className="ob-dialog-top">
        <h2>Your photo</h2>
        <button
          className="ob-text-button"
          aria-label="Close photo editor"
          onClick={onClose}
        >
          Close ×
        </button>
      </div>
      {error ? (
        <p role="alert" className="ob-error">
          {error}
        </p>
      ) : null}
      <div className="ob-crop-layout">
        <div className="ob-crop-preview">
          <div
            className="ob-crop-image-fit"
            style={
              crop
                ? { maxWidth: `${(360 * crop.width) / crop.height}px` }
                : undefined
            }
          >
            <DraftPhoto photo={edited} planner={planner} />
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            flow.setDraft((d) => {
              const p = d.photos.find((p) => p.id === photo.id);
              if (p) {
                p.crop = crop;
                p.goalId = goalId || undefined;
                p.alt = alt.trim();
                p.favorite = favorite;
              }
            });
            onClose();
          }}
        >
          <label>
            Crop shape
            <select
              value={ratio}
              onChange={(e) => {
                setRatio(e.target.value);
                setZoom(1);
                size(e.target.value, 1);
              }}
            >
              {ratio === "custom" ? (
                <option value="custom">Current crop</option>
              ) : null}
              <option value="original">Original proportions</option>
              <option value="square">Square</option>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>
          {crop ? (
            <>
              <label>
                Zoom
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    setZoom(value);
                    size(ratio, value);
                  }}
                />
              </label>
              <label>
                Move left / right
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  disabled={crop.width >= crop.sourceWidth}
                  value={
                    crop.sourceWidth === crop.width
                      ? 50
                      : (crop.x / (crop.sourceWidth - crop.width)) * 100
                  }
                  onChange={(e) =>
                    setCrop({
                      ...crop,
                      x:
                        ((crop.sourceWidth - crop.width) *
                          Number(e.target.value)) /
                        100,
                    })
                  }
                />
              </label>
              <label>
                Move up / down
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  disabled={crop.height >= crop.sourceHeight}
                  value={
                    crop.sourceHeight === crop.height
                      ? 50
                      : (crop.y / (crop.sourceHeight - crop.height)) * 100
                  }
                  onChange={(e) =>
                    setCrop({
                      ...crop,
                      y:
                        ((crop.sourceHeight - crop.height) *
                          Number(e.target.value)) /
                        100,
                    })
                  }
                />
              </label>
            </>
          ) : null}
          <label>
            Link to a goal
            <select value={goalId} onChange={(e) => setGoalId(e.target.value)}>
              <option value="">No specific goal</option>
              {flow.draft.goals
                .filter((g) => g.title.trim())
                .map((g) => (
                  <option value={g.id} key={g.id}>
                    {g.title}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Description for accessibility
            <input
              maxLength={180}
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              placeholder="What is in this photo?"
            />
          </label>
          <label className="ob-checkbox-label">
            <input
              type="checkbox"
              checked={favorite}
              onChange={(e) => setFavorite(e.target.checked)}
            />
            Favorite this photo
          </label>
          <p className="ob-help">
            This description is for accessibility; your daily photos won’t have
            captions.
          </p>
          <div className="ob-dialog-actions">
            <button
              className="ob-button"
              type="submit"
              disabled={!crop || !!error}
            >
              Save photo
            </button>
            <button
              className="ob-text-button"
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    "Remove this photo from your onboarding collection?",
                  )
                ) {
                  flow.setDraft((d) => {
                    d.photos = d.photos.filter((p) => p.id !== photo.id);
                  });
                  onClose();
                }
              }}
            >
              Remove photo
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

export function DailyPreview({
  flow,
  planner,
}: {
  flow: OnboardingFlow;
  planner: Planner;
}) {
  const draft = flow.draft;
  if (!draft.startDate) return <p className="ob-help">Choose a start date for your preview.</p>;
  let preview: ReturnType<typeof onboardingPreview>;
  try {
    preview = onboardingPreview(planner.state, draft);
  } catch (error) {
    return <p className="ob-error" role="alert">
      {error instanceof Error ? error.message : "Check the plan to preview your first day."}
    </p>;
  }
  const { habits, flexible, photos } = preview;
  const date = parseDate(preview.date);
  return (
    <div className="ob-daily-preview" style={paletteStyle(draft.palette)}>
      <p className="ob-preview-year">{date.toLocaleDateString("en-US", { weekday: "long" })}</p>
      <h4>
        {date.toLocaleDateString("en-US", { month: "long", day: "numeric" })}
        <small> {date.getFullYear()}</small>
      </h4>
      <div className="ob-daily-preview-content">
        <div>
          {habits.length > 0 && <h5>On the calendar</h5>}
          {habits.map((h) => (
            <div className="ob-preview-habit" key={h.id}>
              <span className="ob-preview-checkbox" data-status={h.status} aria-hidden="true">
                {h.status === "done" ? "✓" : h.status === "small" ? "•" : ""}
              </span>
              <div>
                {h.title}
                {h.cue ? <small>{h.cue}</small> : null}
                {h.status !== "todo" && <small>{h.status === "done" ? "Done" : "Smaller goal"}</small>}
              </div>
            </div>
          ))}
          {flexible.length > 0 && <h5>This week</h5>}
          {flexible.map(({ habit, target, done }) => (
            <div className="ob-preview-habit" key={habit.id}>
              <div>
                {habit.title}
                <small>{done} of {target} {target === 1 ? "day" : "days"} · Choose your days</small>
              </div>
            </div>
          ))}
          {!habits.length && !flexible.length && <p className="ob-help">Nothing scheduled for this day.</p>}
          <h5 className="ob-preview-notes">Notes for today</h5>
          <span className="ob-preview-writing-line" />
          <span className="ob-preview-writing-line" />
        </div>
        {photos.length ? (
          <div className={`ob-preview-photos count-${photos.length}`}>
            {photos.map((photo) => (
              <DraftPhoto key={photo.id} photo={photo} planner={planner} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function PhotosStep({
  flow,
  planner,
}: {
  flow: OnboardingFlow;
  planner: Planner;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [pinterest, setPinterest] = useState(false);
  const photo = flow.draft.photos.find((p) => p.id === selected);
  const colors = paletteErrors(flow.draft.palette);
  const visible = showAll ? flow.draft.photos : flow.draft.photos.slice(0, 6);
  return (
    <>
      <Heading
        title="Make it feel like you."
        intro="Choose your daily photos and the colors you’ll see in your calendar."
      />
      <div className="ob-personalize">
        <section>
          <div className="ob-section-top">
            <h2>Your photos</h2>
            <button
              className="ob-button ob-sans-button ob-small-button"
              disabled={!!flow.busy}
              onClick={() => picker.current?.click()}
            >
              {flow.busy ? "Adding…" : "+ Add photos"}
            </button>
            <input
              className="ob-visually-hidden"
              ref={picker}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              aria-label="Add your daily photos"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                if (files.length) void flow.addPhotos(files);
                e.target.value = "";
              }}
            />
          </div>
          <p className="ob-photo-intro">
            Bring in images from your life, a vision board, or saved
            inspiration.
          </p>
          <div className="ob-source-row">
            <span>
              {flow.draft.photos.length
                ? `${flow.draft.photos.length} ${flow.draft.photos.length === 1 ? "photo" : "photos"} in your collection`
                : "Your own images, whenever you’re ready"}
            </span>
            <button
              className="ob-text-button ob-underlined"
              onClick={() => setPinterest(!pinterest)}
              aria-expanded={pinterest}
            >
              Add a Pinterest reference
            </button>
          </div>
          {pinterest ? (
            <label className="ob-pinterest-reference">
              Pinterest board link
              <input
                type="url"
                placeholder="https://www.pinterest.com/you/board/"
                value={flow.draft.references.pinterest}
                onChange={(e) =>
                  flow.setDraft((d) => {
                    d.references.pinterest = e.target.value;
                  })
                }
              />
              <span className="ob-help">
                A saved reference link doesn’t activate a live connection.
              </span>
            </label>
          ) : null}
          {visible.length ? (
            <div className="ob-photo-grid">
              {visible.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setSelected(p.id)}
                  aria-label={`Crop or organize ${p.alt || "photo"}`}
                >
                  <DraftPhoto photo={p} planner={planner} />
                  {p.favorite ? (
                    <span className="ob-photo-favorite" aria-label="Favorite">
                      ♥
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : (
            <button
              className="ob-photo-empty"
              disabled={!!flow.busy}
              onClick={() => picker.current?.click()}
            >
              <span>What would you like to see every day?</span>
              <small>
                Add photos from your life or images that connect to your goals.
              </small>
              <span className="ob-text-button">Choose photos +</span>
            </button>
          )}
          {flow.draft.photos.length ? (
            <>
              <div className="ob-gallery-footer">
                <button
                  className="ob-text-button ob-underlined"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll ? "Show fewer images" : "View full collage →"}
                </button>
                <p>
                  {visible.length} of {flow.draft.photos.length}{" "}
                  {flow.draft.photos.length === 1 ? "image" : "images"} shown
                </p>
              </div>
              <p className="ob-help">
                Select a photo to crop it or link it to a goal.
              </p>
            </>
          ) : null}
          <div className="ob-count-row">
            <h3>Photos per day</h3>
            <div className="ob-segmented" aria-label="Photos per day">
              {([2, 3, 4] as const).map((count) => (
                <button
                  key={count}
                  aria-pressed={flow.draft.photoCount === count}
                  onClick={() =>
                    flow.setDraft((d) => {
                      d.photoCount = count;
                    })
                  }
                >
                  {count}
                </button>
              ))}
            </div>
          </div>
          <p className="ob-help">
            Each day keeps its photos until you swap them.
          </p>
        </section>
        <section>
          <h2>Your calendar color</h2>
          <p className="ob-color-help">
            One color for your titles, buttons, and checkmarks.
          </p>
          <div className="ob-swatches">
            {[
              { name: "Ink", color: defaultPalette.accent },
              { name: "Burgundy", color: "#9E2423" },
              { name: "Forest", color: "#355B45" },
            ].map((preset) => (
              <button
                className="ob-swatch-option"
                key={preset.name}
                aria-pressed={
                  flow.draft.palette.accent.toLowerCase() ===
                  preset.color.toLowerCase()
                }
                onClick={() =>
                  flow.setDraft((d) => {
                    d.palette.accent = preset.color;
                  })
                }
              >
                <span
                  className="ob-swatch"
                  style={{ backgroundColor: preset.color }}
                  aria-hidden="true"
                >
                  {flow.draft.palette.accent.toLowerCase() ===
                  preset.color.toLowerCase()
                    ? "✓"
                    : ""}
                </span>
                {preset.name}
              </button>
            ))}
          </div>
          <details className="ob-custom-colors">
            <summary>Customize colors</summary>
            <div>
              {(
                [
                  { key: "accent", label: "Titles, buttons & checkmarks" },
                  { key: "red", label: "Calendar accents" },
                  { key: "ink", label: "Body text" },
                  { key: "paper", label: "Paper" },
                ] as const
              ).map(({ key, label }) => (
                <label key={key}>
                  <span>{label}</span>
                  <input
                    type="color"
                    aria-label={label}
                    value={flow.draft.palette[key]}
                    onChange={(e) =>
                      flow.setDraft((d) => {
                        d.palette[key] = e.target.value;
                      })
                    }
                  />
                  <span className="ob-color-value">
                    {flow.draft.palette[key].toUpperCase()}
                  </span>
                </label>
              ))}
              <button
                className="ob-text-button ob-underlined"
                onClick={() =>
                  flow.setDraft((d) => {
                    d.palette = { ...defaultPalette };
                  })
                }
              >
                Restore default colors
              </button>
            </div>
          </details>
          {colors.length ? (
            <p className="ob-error" role="alert">
              {colors.join(" ")}
            </p>
          ) : null}
          <div className="ob-preview-label">
            <h3>Your daily page</h3>
            <span>Your plan preview</span>
          </div>
          <DailyPreview flow={flow} planner={planner} />
        </section>
      </div>
      <p className="ob-optional-note">
        Photos are optional. You can add them and change your colors anytime.
      </p>
      {photo ? (
        <CropPhotoDialog
          photo={photo}
          flow={flow}
          planner={planner}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </>
  );
}
