"use client";
import { useEffect, useRef, useState } from "react";
import {
  Empty,
  GoalSelect,
  PageHeading,
  PhotoImage,
  type Planner,
  type View,
} from "./planner-ui";

export function VisionView({
  planner,
  onView,
}: {
  planner: Planner;
  onView: (view: View) => void;
}) {
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [boardId, setBoardId] = useState(planner.state.pinterestBoardId || "");
  const upload = useRef<HTMLInputElement>(null);
  const photos = planner.state.photos.filter(
    (p) =>
      filter === "all" ||
      (filter === "favorites" && p.favorite) ||
      (filter === "unassigned" && !p.goalId) ||
      p.goalId === filter,
  );
  const board = planner.state.pinterestBoardId;
  const connected = planner.connections.pinterest;
  const loadPinterest = planner.loadPinterest;
  useEffect(() => {
    if (!connected || !board) return;
    const refresh = () => {
      if (document.visibilityState === "visible")
        void loadPinterest(board).catch(() => {});
    };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 15 * 60 * 1000);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      clearInterval(timer);
    };
  }, [board, connected, loadPinterest]);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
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
      setBusy(false);
    }
  };
  return (
    <div className="standard-page vision-page">
      <PageHeading eyebrow="A little more of this" title="Vision Board">
        <p>Your own photos, places, and possibilities.</p>
      </PageHeading>
      <div className="vision-toolbar">
        <label>
          Show
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All images</option>
            <option value="favorites">Favorites</option>
            <option value="unassigned">Not assigned to a goal</option>
            {planner.state.goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </label>
        <button
          className="outline-button"
          disabled={busy}
          onClick={() => upload.current?.click()}
        >
          {busy ? "Adding…" : "+ Add images"}
        </button>
        <input
          ref={upload}
          className="visually-hidden"
          tabIndex={-1}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          aria-label="Upload inspiration images"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            if (files.length) void run(() => planner.addPhotos(files));
            e.target.value = "";
          }}
        />
      </div>
      {error ? (
        <p role="alert" className="error-text">
          {error}
        </p>
      ) : null}
      {photos.length ? (
        <div className="vision-grid">
          {photos.map((photo) => (
            <article className="vision-tile" key={photo.id}>
              <PhotoImage photo={photo} src={planner.photoUrl(photo)} />
              <div className="tile-controls">
                <button
                  className="text-button favorite-button"
                  aria-label={`${photo.favorite ? "Unfavorite" : "Favorite"} ${photo.alt || "photo"}`}
                  aria-pressed={photo.favorite}
                  onClick={() =>
                    planner.update((d) => {
                      const p = d.photos.find((p) => p.id === photo.id);
                      if (p) p.favorite = !p.favorite;
                    })
                  }
                >
                  {photo.favorite ? "♥" : "♡"}
                </button>
                <button
                  className="text-button"
                  onClick={() =>
                    setEditing(editing === photo.id ? null : photo.id)
                  }
                  aria-expanded={editing === photo.id}
                >
                  Organize
                </button>
                {photo.sourceUrl ? (
                  <a href={photo.sourceUrl} target="_blank" rel="noreferrer">
                    Source ↗
                  </a>
                ) : null}
              </div>
              {editing === photo.id ? (
                <div className="photo-details">
                  <label>
                    Description for accessibility
                    <input
                      value={photo.alt}
                      onChange={(e) =>
                        planner.update((d) => {
                          const p = d.photos.find((p) => p.id === photo.id);
                          if (p) p.alt = e.target.value;
                        })
                      }
                    />
                  </label>
                  <label>
                    Connect to a goal
                    <GoalSelect
                      id={`photo-goal-${photo.id}`}
                      value={photo.goalId}
                      planner={planner}
                      onChange={(goalId) =>
                        planner.update((d) => {
                          const p = d.photos.find((p) => p.id === photo.id);
                          if (p) p.goalId = goalId || undefined;
                        })
                      }
                    />
                  </label>
                  <SourceLink
                    key={photo.id}
                    saved={photo.sourceUrl || ""}
                    onSave={(url) =>
                      planner.update((d) => {
                        const p = d.photos.find((p) => p.id === photo.id);
                        if (p) p.sourceUrl = url || undefined;
                      })
                    }
                  />
                  <button
                    className="text-button"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Remove this image from your library and daily selections?",
                        )
                      )
                        planner.update((d) => {
                          d.photos = d.photos.filter((p) => p.id !== photo.id);
                          for (const date of Object.keys(d.dailyPhotoIds))
                            d.dailyPhotoIds[date] = d.dailyPhotoIds[
                              date
                            ].filter((id) => id !== photo.id);
                        });
                    }}
                  >
                    Remove image
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <Empty>
          <p>
            {filter === "all"
              ? "What does the life you’re imagining look like?"
              : "No images in this collection yet."}
          </p>
          <p>
            {filter === "all"
              ? "Bring photographs from your life, a collage, or images you have permission to use. Favorite the ones you want to see more often."
              : "Choose another filter, or organize your images by goal."}
          </p>
          {filter === "all" ? (
            <button
              className="outline-button"
              onClick={() => upload.current?.click()}
            >
              Choose your first photos
            </button>
          ) : null}
        </Empty>
      )}
      <section className="pinterest-section plan-section">
        <div className="section-title-row">
          <h2>From Pinterest</h2>
          {connected ? (
            <span className="connection-label">Connected</span>
          ) : null}
        </div>
        {connected ? (
          <>
            <form
              className="inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (boardId.trim()) {
                  planner.update((d) => {
                    d.pinterestBoardId = boardId.trim();
                  });
                  void run(() => planner.loadPinterest(boardId.trim()));
                }
              }}
            >
              <label>
                Pinterest board ID
                <input
                  required
                  value={boardId}
                  onChange={(e) => setBoardId(e.target.value)}
                  placeholder="Your authorized board ID"
                />
              </label>
              <button className="outline-button" type="submit" disabled={busy}>
                Load board
              </button>
            </form>
            <p className="fine-print">
              New pins refresh when you open this page, return to it, and about
              every 15 minutes while it is open. Images stay linked to
              Pinterest.
            </p>
            {planner.pinterestStatus ? (
              <p role="status" className="fine-print">
                {planner.pinterestStatus}
              </p>
            ) : null}
            <div className="vision-grid pinterest-grid">
              {planner.pinterestPins.map((pin) => (
                <a
                  key={pin.id}
                  className="pinterest-tile"
                  href={pin.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <img
                    src={pin.imageUrl}
                    alt={pin.alt || "Pinterest inspiration"}
                    loading="lazy"
                  />
                  <span>View on Pinterest ↗</span>
                </a>
              ))}
            </div>
            {planner.pinterestHasMore && board ? (
              <button
                className="outline-button"
                disabled={busy}
                onClick={() =>
                  void run(() => planner.loadPinterest(board, true))
                }
              >
                Load more pins
              </button>
            ) : null}
          </>
        ) : (
          <>
            <p>
              Connect a board to see new pins here as you add them. Your
              uploaded photos work on their own.
            </p>
            <button
              className="outline-button"
              onClick={() => onView("settings")}
            >
              Pinterest connection
            </button>
          </>
        )}
      </section>
    </div>
  );
}

function SourceLink({
  saved,
  onSave,
}: {
  saved: string;
  onSave: (url: string) => boolean;
}) {
  const [value, setValue] = useState(saved);
  const [error, setError] = useState(false);
  useEffect(() => {
    setValue(saved);
    setError(false);
  }, [saved]);
  const commit = () => {
    const link = value.trim();
    if (link === saved) {
      setError(false);
      return;
    }
    if (link) {
      try {
        const url = new URL(link);
        if (
          !link.startsWith("https://") ||
          url.protocol !== "https:" ||
          url.username ||
          url.password
        )
          throw new Error();
      } catch {
        setError(true);
        return;
      }
    }
    setError(!onSave(link));
  };
  return (
    <label>
      Original source link (optional)
      <input
        type="url"
        placeholder="https://example.com/photo"
        maxLength={2000}
        value={value}
        aria-invalid={error}
        aria-describedby="source-help"
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onChange={(e) => {
          setValue(e.target.value);
          setError(false);
        }}
      />
      <span
        id="source-help"
        className={error ? "error-text" : "fine-print"}
        role={error ? "alert" : undefined}
      >
        {error
          ? "Use a full https link without a username or password. Your saved link is unchanged."
          : "Example · https://example.com/photo"}
      </span>
    </label>
  );
}
