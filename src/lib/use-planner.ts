"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import type { PlannerState, Photo, PinterestPin } from "./types";
import { emptyState, localDate, uid } from "./domain";
import { readLocal, writeLocal, type LocalEnvelope } from "./local-store";
import { validateState } from "./validate";
import { supabase } from "./supabase";
import { matchesNotionTracker, notionTrackerId } from "./notion-tracker";
import { needsGuestPlanChoice, prepareGuestPlanChoice, type GuestPlanChoice } from "./guest-plan";
import { createOnboardingDraft } from "./onboarding";
import { writeDraft } from "./onboarding-store";
import { fetchNotionPreview } from "./notion-import";

const message = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Please try again.";
class StaleOperation extends Error {
  constructor() {
    super("This operation belongs to a previous account or calendar.");
  }
}
type Context = { epoch: number; key: string; account: string | null };
type CloudContext = Context & {
  account: string;
  token: string;
  client: SupabaseClient;
};
async function compress(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Choose a JPG, PNG, or WebP photo.");
  if (file.size > 20_000_000)
    throw new Error("Choose a photo smaller than 20 MB.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Your browser could not prepare this photo.");
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}
async function asDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read a backup photo."));
    reader.readAsDataURL(blob);
  });
}
async function digest(value: ArrayBuffer) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", value)),
  )
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}

export function usePlanner() {
  const [state, setState] = useState<PlannerState>(emptyState);
  const current = useRef(state);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const signingInRef = useRef(false);
  const userRef = useRef<User | null>(null);
  const [guestPlanChoice, setGuestPlanChoice] = useState(false);
  const guestPlanCandidate = useRef<{ context: Context; state: PlannerState } | null>(null);
  const choosingGuestPlan = useRef(false);
  const key = useRef("guest");
  const epoch = useRef(0);
  const mounted = useRef(true);
  const generation = useRef(0);
  const revision = useRef(0);
  const dirty = useRef(false);
  const localQueue = useRef<Promise<void>>(Promise.resolve());
  const localWrite = useRef(0);
  const localSaved = useRef(-1);
  const localFailed = useRef(false);
  const localPending = useRef(false);
  const history = useRef<
    Array<{ state: PlannerState; notionChanges: string[] }>
  >([]);
  const [canUndo, setCanUndo] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Opening your calendar…");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const conflictRef = useRef(false);
  const busy = useRef<number | null>(null);
  const notionBusy = useRef<number | null>(null);
  const notionRequests = useRef(new Set<AbortController>());
  const pinBusy = useRef<number | null>(null);
  const connectionVersion = useRef({ notion: 0, pinterest: 0 });
  const [connections, setConnections] = useState({
    notion: false,
    pinterest: false,
  });
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [pinterestPins, setPinterestPins] = useState<PinterestPin[]>([]);
  const [pinterestStatus, setPinterestStatus] = useState("");
  const [pinterestHasMore, setPinterestHasMore] = useState(false);
  const pinCursor = useRef<string | undefined>(undefined);
  const pinBoard = useRef("");
  const syncRef = useRef<() => Promise<void>>(async () => {});
  const notionSyncRef = useRef<(retry?: boolean) => Promise<void>>(
    async () => {},
  );
  const context = useCallback(
    (): Context => ({
      epoch: epoch.current,
      key: key.current,
      account: userRef.current?.id ?? null,
    }),
    [],
  );
  const isCurrent = useCallback(
    (ctx: Context) =>
      mounted.current &&
      ctx.epoch === epoch.current &&
      ctx.key === key.current &&
      ctx.account === (userRef.current?.id ?? null),
    [],
  );
  const check = useCallback(
    (ctx: Context) => {
      if (!isCurrent(ctx)) throw new StaleOperation();
    },
    [isCurrent],
  );
  const report = useCallback(
    (error: unknown, ctx: Context) => {
      if (isCurrent(ctx) && !(error instanceof StaleOperation))
        setNotice(message(error));
    },
    [isCurrent],
  );
  const commit = useCallback((next: PlannerState) => {
    if (notionTrackerId(current.current.profile.referenceLinks?.notion) !==
        notionTrackerId(next.profile.referenceLinks?.notion)) {
      connectionVersion.current.notion++;
      for (const request of notionRequests.current) request.abort();
      notionRequests.current.clear();
    }
    current.current = next;
    setState(next);
  }, []);
  const localStatus = useCallback(
    () =>
      localFailed.current
        ? "Not saved on this device"
        : localSaved.current < generation.current
          ? "Saving on this device…"
          : userRef.current
            ? "Saved on this device · cloud pending"
            : "Saved on this device",
    [],
  );
  const persist = useCallback(
    (s: PlannerState, ctx: Context = context(), g = generation.current) => {
      check(ctx);
      const serial = ++localWrite.current;
      localPending.current = true;
      const value: LocalEnvelope = {
        state: structuredClone(s),
        revision: revision.current,
        dirty: dirty.current,
      };
      // The key and envelope belong to the initiating account even if auth changes while queued.
      const task = localQueue.current
        .catch(() => {})
        .then(() => writeLocal(ctx.key, value));
      localQueue.current = task;
      void task.then(
        () => {
          if (isCurrent(ctx)) {
            localSaved.current = Math.max(localSaved.current, g);
            if (serial === localWrite.current) {
              localFailed.current = false;
              localPending.current = false;
            }
          }
        },
        (error) => {
          if (isCurrent(ctx) && serial === localWrite.current) {
            localPending.current = false;
            localFailed.current = true;
            setSaveStatus("Not saved on this device");
            setNotice(message(error));
          }
        },
      );
      return task;
    },
    [check, context, isCurrent],
  );
  const update = useCallback(
    (recipe: (draft: PlannerState) => void, undoNotion = true, expectedAccount?: string) => {
      const ctx = context();
      if (!readyRef.current || guestPlanCandidate.current || (expectedAccount && ctx.key !== expectedAccount)) return false;
      try {
        const next = structuredClone(current.current);
        recipe(next);
        const checked = validateState(next);
        if (JSON.stringify(checked) === JSON.stringify(current.current))
          return true;
        const notionChanges = undoNotion
          ? Object.values(checked.occurrences)
              .filter(
                (o) =>
                  o.notionPageId &&
                  current.current.occurrences[o.id] &&
                  o.status !== current.current.occurrences[o.id].status,
              )
              .map((o) => o.id)
          : [];
        history.current.push({
          state: structuredClone(current.current),
          notionChanges,
        });
        if (history.current.length > 12) history.current.shift();
        setCanUndo(true);
        const g = ++generation.current;
        dirty.current = true;
        commit(checked);
        setSaveStatus("Saving on this device…");
        void persist(checked, ctx, g)
          .then(() => {
            if (isCurrent(ctx) && g === generation.current)
              setSaveStatus(localStatus());
          })
          .catch(() => {});
        return true;
      } catch (error) {
        report(error, ctx);
        return false;
      }
    },
    [commit, context, isCurrent, localStatus, persist, report],
  );
  const cloudContext = useCallback(
    async (ctx: Context = context()): Promise<CloudContext> => {
      check(ctx);
      if (!supabase || !ctx.account)
        throw new Error(
          "Sign in to use cloud saving or connect another service.",
        );
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();
      check(ctx);
      if (error || !session || session.user.id !== ctx.account)
        throw new Error(
          "Your sign-in has changed or expired. Please sign in again.",
        );
      const token = session.access_token;
      const client = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        },
      );
      return { ...ctx, account: ctx.account, token, client };
    },
    [check, context],
  );
  const api = useCallback(
    async (path: string, options: RequestInit = {}, given?: CloudContext) => {
      const ctx = given ?? (await cloudContext());
      check(ctx);
      const response = await fetch(path, {
        ...options,
        headers: {
          ...options.headers,
          "Content-Type": "application/json",
          Authorization: `Bearer ${ctx.token}`,
        },
      });
      check(ctx);
      const body = await response.json();
      check(ctx);
      if (!response.ok)
        throw new Error(
          body.error || "The connection could not complete. Please retry.",
        );
      return body;
    },
    [check, cloudContext],
  );
  const refreshConnections = useCallback(
    async (given?: CloudContext) => {
      const ctx = context();
      try {
        const cloud = given ?? (await cloudContext(ctx));
        const versions = { ...connectionVersion.current };
        const data = await api("/api/connections/status", {}, cloud);
        check(cloud);
        setConnections((prev) => ({
          notion:
            versions.notion === connectionVersion.current.notion
              ? !!data.providers?.notion?.connected
              : prev.notion,
          pinterest:
            versions.pinterest === connectionVersion.current.pinterest
              ? !!data.providers?.pinterest?.connected
              : prev.pinterest,
        }));
      } catch (error) {
        if (isCurrent(ctx) && !(error instanceof StaleOperation))
          setNotice("Connections could not be checked. Retry in Setup.");
      }
    },
    [api, check, cloudContext, context, isCurrent],
  );
  const loadCloud = useCallback(async () => {
    const ctx = context();
    const g = generation.current;
    try {
      if (busy.current === ctx.epoch)
        throw new Error(
          "Wait for the current save to finish before loading the cloud copy.",
        );
      const cloud = await cloudContext(ctx);
      const { data, error } = await cloud.client
        .from("planner_states")
        .select("data,revision")
        .eq("user_id", cloud.account)
        .maybeSingle();
      check(ctx);
      if (error) throw error;
      if (!data) throw new Error("There is no cloud copy yet.");
      if (g !== generation.current)
        throw new Error(
          "You made another edit while loading. Export your local work, then load the cloud copy again.",
        );
      const next = validateState(data.data);
      const remoteRevision = Number(data.revision);
      if (!Number.isSafeInteger(remoteRevision) || remoteRevision < 0)
        throw new Error("The cloud copy has an invalid revision.");
      generation.current++;
      commit(next);
      revision.current = remoteRevision;
      dirty.current = false;
      conflictRef.current = false;
      setConflict(false);
      history.current = [];
      setCanUndo(false);
      try {
        await persist(next, ctx);
        check(ctx);
        setSaveStatus("Saved privately in the cloud");
        setNotice("Loaded your cloud copy.");
      } catch (error) {
        if (isCurrent(ctx)) {
          setSaveStatus("Saved in cloud · device backup failed");
          report(error, ctx);
        }
      }
    } catch (error) {
      report(error, ctx);
    }
  }, [check, cloudContext, commit, context, isCurrent, persist, report]);
  const sync = useCallback(async () => {
    const ctx = context();
    if (
      !readyRef.current ||
      guestPlanCandidate.current ||
      !supabase ||
      !ctx.account ||
      busy.current === ctx.epoch ||
      conflictRef.current ||
      !dirty.current
    )
      return;
    busy.current = ctx.epoch;
    let succeeded = false;
    try {
      const cloud = await cloudContext(ctx);
      check(ctx);
      const g = generation.current;
      const expected = revision.current;
      const snapshot = structuredClone(current.current);
      const originalPhotos = new Map(snapshot.photos.map((p) => [p.id, p.src]));
      const originalAssets = { ...(snapshot.assets ?? {}) };
      setSaveStatus("Saving privately…");
      const uploaded = new Map<string, string>();
      async function upload(src: string) {
        if (!src.startsWith("data:")) return src;
        if (uploaded.has(src)) return uploaded.get(src)!;
        check(ctx);
        const blob = await (await fetch(src)).blob();
        check(ctx);
        const hash = await digest(await blob.arrayBuffer());
        check(ctx);
        const ext =
          blob.type === "image/png"
            ? "png"
            : blob.type === "image/webp"
              ? "webp"
              : "jpg";
        const path = `${cloud.account}/image-${hash}.${ext}`;
        const { error } = await cloud.client.storage
          .from("planner-photos")
          .upload(path, blob, { upsert: false, contentType: blob.type });
        check(ctx);
        if (
          error &&
          String((error as { statusCode?: string | number }).statusCode) !==
            "409"
        )
          throw error;
        const stored = `storage:${path}`;
        uploaded.set(src, stored);
        return stored;
      }
      for (const [id, src] of Object.entries(snapshot.assets ?? {})) {
        snapshot.assets![id] = await upload(src);
        check(ctx);
      }
      for (const photo of snapshot.photos) {
        photo.src = await upload(photo.src);
        check(ctx);
      }
      if (conflictRef.current || revision.current !== expected)
        throw new Error(
          "The cloud copy changed while photos were uploading. Retry saving.",
        );
      const { data, error } = await cloud.client.rpc("save_planner_state", {
        expected_revision: expected,
        data: snapshot,
      });
      check(ctx);
      if (error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      if (result?.conflict || result?.ok === false) {
        conflictRef.current = true;
        setConflict(true);
        throw new Error(
          "Another device saved changes. Your edits are kept here. Export a backup, then load the cloud copy in Setup.",
        );
      }
      const nextRevision = Number(result?.revision ?? data);
      if (!Number.isSafeInteger(nextRevision) || nextRevision < 1)
        throw new Error("Cloud save returned an unexpected response.");
      revision.current = nextRevision;
      dirty.current = g !== generation.current;
      const next = structuredClone(current.current);
      for (const [id, src] of Object.entries(snapshot.assets ?? {})) {
        if (next.assets?.[id] === originalAssets[id]) next.assets[id] = src;
      }
      for (const photo of snapshot.photos) {
        const actual = next.photos.find((p) => p.id === photo.id);
        if (actual && actual.src === originalPhotos.get(photo.id))
          actual.src = photo.src;
      }
      commit(next);
      succeeded = true;
      try {
        await persist(next, ctx);
        check(ctx);
        setSaveStatus(
          dirty.current ? localStatus() : "Saved privately in the cloud",
        );
      } catch (error) {
        if (isCurrent(ctx)) {
          setSaveStatus(
            dirty.current
              ? "Not saved on this device"
              : "Saved in cloud · device backup failed",
          );
          report(error, ctx);
        }
      }
    } catch (error) {
      if (isCurrent(ctx) && !(error instanceof StaleOperation)) {
        setSaveStatus(
          localFailed.current
            ? "Not saved on this device"
            : localSaved.current < generation.current
              ? "Device save pending · cloud needs attention"
              : "Saved on this device · cloud needs attention",
        );
        setNotice(message(error));
      }
    } finally {
      if (busy.current === ctx.epoch) busy.current = null;
      if (succeeded && isCurrent(ctx) && dirty.current && !conflictRef.current)
        setTimeout(() => {
          if (isCurrent(ctx)) void syncRef.current();
        }, 50);
    }
  }, [check, cloudContext, commit, context, isCurrent, localStatus, persist]);
  syncRef.current = sync;

  useEffect(() => {
    mounted.current = true;
    let alive = true;
    async function initialize(u: User | null) {
      const nextEpoch = ++epoch.current;
      readyRef.current = false;
      setReady(false);
      userRef.current = u;
      setUser(u);
      guestPlanCandidate.current = null;
      choosingGuestPlan.current = false;
      setGuestPlanChoice(false);
      key.current = u ? `user:${u.id}` : "guest";
      generation.current++;
      const ctx: Context = {
        epoch: nextEpoch,
        key: key.current,
        account: u?.id ?? null,
      };
      commit(emptyState());
      revision.current = 0;
      dirty.current = false;
      history.current = [];
      setCanUndo(false);
      setUrls({});
      setPinterestPins([]);
      setPinterestHasMore(false);
      setPinterestStatus("");
      pinCursor.current = undefined;
      pinBoard.current = "";
      setConnections({ notion: false, pinterest: false });
      connectionVersion.current.notion++;
      connectionVersion.current.pinterest++;
      conflictRef.current = false;
      setConflict(false);
      localFailed.current = false;
      localSaved.current = -1;
      localPending.current = false;
      setNotice("");
      setSaveStatus("Opening your calendar…");
      try {
        await localQueue.current.catch(() => {});
        check(ctx);
        let local = await readLocal(ctx.key);
        check(ctx);
        let remote: { data: unknown; revision: number } | null = null;
        let remoteKnown = !u;
        let cloud: CloudContext | undefined;
        if (u && supabase) {
          try {
            cloud = await cloudContext(ctx);
            const result = await cloud.client
              .from("planner_states")
              .select("data,revision")
              .eq("user_id", u.id)
              .maybeSingle();
            check(ctx);
            if (result.error) throw result.error;
            remote = result.data;
            remoteKnown = true;
          } catch (error) {
            check(ctx);
            setNotice(
              "Cloud could not be reached. Your device copy is available; retry saving when connected.",
            );
          }
          // An unavailable server is not evidence that this user's account is empty.
          if (!local && !remote && remoteKnown) {
            const guest = await readLocal("guest");
            check(ctx);
            if (needsGuestPlanChoice(local, !!remote, remoteKnown, guest)) {
              guestPlanCandidate.current = { context: ctx, state: guest!.state };
              setGuestPlanChoice(true);
            }
          }
        }
        let next = emptyState();
        if (remote && (!local || !local.dirty)) {
          next = validateState(remote.data);
          revision.current = Number(remote.revision);
          dirty.current = false;
        } else {
          next = local ? validateState(local.state) : emptyState();
          revision.current = local?.revision ?? 0;
          dirty.current = local?.dirty ?? false;
          if (
            remote &&
            local?.dirty &&
            Number(remote.revision) !== local.revision
          ) {
            conflictRef.current = true;
            setConflict(true);
            setNotice(
              "This device and the cloud have different changes. Export a backup before loading the cloud copy.",
            );
          }
        }
        check(ctx);
        commit(next);
        // An empty account must not silently inherit this browser's guest plan.
        // Do not persist even a blank account envelope until the choice is made,
        // so reloading cannot bypass the choice or upload the guest's images.
        if (!guestPlanCandidate.current) await persist(next, ctx);
        check(ctx);
        setSaveStatus(
          guestPlanCandidate.current
            ? "Choose how to begin your account"
            : u && !dirty.current && remote
            ? "Saved privately in the cloud"
            : localStatus(),
        );
        if (u && cloud) void refreshConnections(cloud);
      } catch (error) {
        if (isCurrent(ctx)) {
          localFailed.current = true;
          setSaveStatus("Not saved on this device");
        }
        report(error, ctx);
      } finally {
        if (alive && isCurrent(ctx)) {
          readyRef.current = true;
          setReady(true);
        }
      }
    }
    if (!supabase) {
      void initialize(null);
      return () => {
        alive = false;
        mounted.current = false;
        epoch.current++;
      };
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        (event === "SIGNED_IN" && session?.user.id !== userRef.current?.id) ||
        event === "SIGNED_OUT"
      ) {
        // Invalidate in-flight operations immediately; defer getSession outside the auth callback.
        epoch.current++;
        readyRef.current = false;
        setTimeout(() => {
          if (alive) void initialize(session?.user ?? null);
        }, 0);
      }
    });
    const initialEpoch = epoch.current;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (alive && epoch.current === initialEpoch) {
        if (error) setNotice(message(error));
        void initialize(data.session?.user ?? null);
      }
    });
    return () => {
      alive = false;
      mounted.current = false;
      epoch.current++;
      subscription.unsubscribe();
    };
  }, [
    check,
    cloudContext,
    commit,
    isCurrent,
    localStatus,
    persist,
    refreshConnections,
    report,
  ]);
  useEffect(() => {
    if (!ready || !user) return;
    const timer = setTimeout(() => void sync(), 1000);
    return () => clearTimeout(timer);
  }, [state, ready, user, sync]);
  useEffect(() => {
    const online = () => {
      void syncRef.current();
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (localFailed.current || localPending.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("online", online);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);
  useEffect(() => {
    if (!ready || !user || !supabase) return;
    const ctx = context();
    let stopped = false;
    async function resolve() {
      try {
        const cloud = await cloudContext(ctx);
        const sources = new Set(
          [
            ...state.photos.map((p) => p.src),
            ...Object.values(state.assets ?? {}),
          ].filter((src) => src.startsWith("storage:")),
        );
        const entries = await Promise.all(
          [...sources].map(async (src) => {
            check(ctx);
            const { data, error } = await cloud.client.storage
              .from("planner-photos")
              .createSignedUrl(src.slice(8), 3600);
            check(ctx);
            if (error) throw error;
            return [src, data.signedUrl] as const;
          }),
        );
        if (!stopped && isCurrent(ctx)) setUrls(Object.fromEntries(entries));
      } catch (error) {
        if (!stopped) report(error, ctx);
      }
    }
    void resolve();
    const interval = setInterval(() => void resolve(), 45 * 60_000);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [
    state.photos,
    state.assets,
    user,
    ready,
    check,
    cloudContext,
    context,
    isCurrent,
    report,
  ]);
  // Retry the current snapshot without replaying the tap, adding an undo step, or bypassing revision checks.
  const retrySave = useCallback(async () => {
    const ctx = context();
    if (!readyRef.current || conflictRef.current || guestPlanCandidate.current) return;
    try {
      setNotice("");
      setSaveStatus("Saving on this device…");
      const g = generation.current;
      await persist(current.current, ctx, g);
      check(ctx);
      if (g === generation.current) setSaveStatus(ctx.account && !dirty.current ? "Saved privately in the cloud" : localStatus());
      if (ctx.account) await syncRef.current();
    } catch (error) { report(error,ctx); }
  }, [check,context,localStatus,persist,report]);

  const undo = useCallback(() => {
    const ctx = context();
    if (!readyRef.current) return;
    const stored = history.current.pop();
    if (!stored) return;
    const prev = structuredClone(stored.state);
    for (const id of stored.notionChanges) {
      const o = prev.occurrences[id];
      if (
        o?.notionPageId &&
        o.status !== current.current.occurrences[id]?.status
      ) {
        o.notionSync = "pending";
        o.updatedAt = new Date().toISOString();
      }
    }
    const g = ++generation.current;
    dirty.current = true;
    commit(prev);
    setSaveStatus("Saving on this device…");
    void persist(prev, ctx, g)
      .then(() => {
        if (isCurrent(ctx) && g === generation.current)
          setSaveStatus(localStatus());
      })
      .catch(() => {});
    setCanUndo(history.current.length > 0);
    setNotice("Last change undone.");
  }, [commit, context, isCurrent, localStatus, persist]);
  const signIn = useCallback(async () => {
    if (signingInRef.current) return false;
    signingInRef.current = true;
    setSigningIn(true);
    const ctx = context();
    try {
      if (!supabase)
        throw new Error(
          "Cloud sign-in is not configured yet. Follow the free setup guide.",
        );
      await localQueue.current;
      check(ctx);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: { redirectTo: window.location.origin + "/" },
      });
      if (error) throw error;
      return true;
    } catch (error) {
      report(error, ctx);
      return false;
    } finally {
      signingInRef.current = false;
      if (mounted.current) setSigningIn(false);
    }
  }, [check, context, report]);
  const signOut = useCallback(async () => {
    const ctx = context();
    try {
      await syncRef.current();
      check(ctx);
      await localQueue.current;
      check(ctx);
      if (dirty.current)
        throw new Error(
          "Your cloud copy is not up to date. Export a backup, then retry saving before signing out.",
        );
      const { error } = await supabase!.auth.signOut();
      if (error) throw error;
      return true;
    } catch (error) {
      report(error, ctx);
      return false;
    }
  }, [check, context, report]);
  const chooseGuestPlan = useCallback(async (choice: GuestPlanChoice) => {
    const candidate = guestPlanCandidate.current;
    if (!candidate || choosingGuestPlan.current) return false;
    const ctx = candidate.context;
    choosingGuestPlan.current = true;
    try {
      check(ctx);
      const envelope = prepareGuestPlanChoice(choice, candidate.state);
      // Use a new draft key rather than deleting an unfinished browser draft.
      // This also prevents an old OAuth handoff from repopulating a fresh plan.
      if (choice === "fresh") {
        const draftKey = `handoff:${uid()}`;
        const draft = createOnboardingDraft();
        draft.saving = "cloud";
        await writeDraft(draftKey, draft);
        check(ctx);
        sessionStorage.setItem("fyn-onboarding-auth", draftKey);
        localStorage.setItem(`fyn-onboarding-active:${ctx.key}`, draftKey);
      } else {
        sessionStorage.removeItem("fyn-onboarding-auth");
        localStorage.removeItem(`fyn-onboarding-active:${ctx.key}`);
      }
      const task = localQueue.current.catch(() => {}).then(() => {
        check(ctx);
        return writeLocal(ctx.key, envelope);
      });
      localQueue.current = task;
      await task;
      check(ctx);
      revision.current = envelope.revision;
      dirty.current = envelope.dirty;
      localSaved.current = ++generation.current;
      localFailed.current = false;
      guestPlanCandidate.current = null;
      setGuestPlanChoice(false);
      commit(envelope.state);
      setSaveStatus(localStatus());
      setNotice(choice === "guest"
        ? "Your browser plan was copied to this account. The browser original is still saved separately."
        : "Your account starts with a new plan. The browser original is still saved separately.");
      return true;
    } catch (error) {
      report(error, ctx);
      return false;
    } finally {
      if (isCurrent(ctx)) choosingGuestPlan.current = false;
    }
  }, [check, commit, isCurrent, localStatus, report]);
  const flush = useCallback(async (cloud = false, expectedAccount?: string) => {
    const ctx = context();
    if (guestPlanCandidate.current) throw new Error("Choose how to begin this account before saving.");
    if (expectedAccount && ctx.key !== expectedAccount) throw new StaleOperation();
    await localQueue.current;
    check(ctx);
    if (localFailed.current) throw new Error("Your calendar could not be saved on this device. Please try again.");
    if (cloud) {
      if (!ctx.account) throw new Error("Sign in before saving to the cloud.");
      const deadline = Date.now() + 60000;
      while (busy.current === ctx.epoch && Date.now() < deadline) {
        await new Promise<void>(resolve => setTimeout(resolve, 100));
        check(ctx);
      }
      await syncRef.current();
      check(ctx);
      await localQueue.current;
      check(ctx);
      if (dirty.current || conflictRef.current) throw new Error("Your draft is safe on this device, but cloud saving has not finished. Resolve the save message and try again.");
    }
  }, [check, context]);
  const exportData = useCallback(async () => {
    const ctx = context();
    try {
      const exported = structuredClone(current.current);
      const sources = [
        ...exported.photos.map((p) => p.src),
        ...Object.values(exported.assets ?? {}),
      ];
      const cloud = sources.some((src) => src.startsWith("storage:"))
        ? await cloudContext(ctx)
        : undefined;
      const downloads = new Map<string, string>();
      async function include(src: string) {
        check(ctx);
        if (!src.startsWith("storage:")) return src;
        if (downloads.has(src)) return downloads.get(src)!;
        if (!cloud)
          throw new Error("Sign in to include cloud photos in your backup.");
        const { data, error } = await cloud.client.storage
          .from("planner-photos")
          .download(src.slice(8));
        check(ctx);
        if (error) throw error;
        const encoded = await asDataUrl(data);
        check(ctx);
        downloads.set(src, encoded);
        return encoded;
      }
      for (const [id, src] of Object.entries(exported.assets ?? {}))
        exported.assets![id] = await include(src);
      for (const photo of exported.photos) photo.src = await include(photo.src);
      check(ctx);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(exported, null, 2)], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `future-you-now-${localDate()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(
        "Backup downloaded, including your photos. Keep it somewhere private.",
      );
    } catch (error) {
      report(error, ctx);
    }
  }, [check, cloudContext, context, report]);
  const importData = useCallback(
    async (file: File) => {
      const ctx = context();
      try {
        if (file.size > 40_000_000)
          throw new Error("Choose a backup smaller than 40 MB.");
        const text = await file.text();
        check(ctx);
        const next = validateState(JSON.parse(text));
        if (
          [
            ...next.photos.map((p) => p.src),
            ...Object.values(next.assets ?? {}),
          ].some((src) => src.startsWith("storage:"))
        )
          throw new Error(
            "Export a complete backup from the original account so your photos come with it.",
          );
        if (
          !update((d) => Object.assign(d, next, { assets: next.assets }), false)
        )
          return;
        check(ctx);
        setNotice("Calendar imported. You can undo this change.");
      } catch (error) {
        report(error, ctx);
      }
    },
    [check, context, report, update],
  );
  const addPhotos = useCallback(
    async (files: FileList | File[]) => {
      const ctx = context();
      try {
        const list = Array.from(files);
        if (current.current.photos.length + list.length > 150)
          throw new Error("Keep up to 150 photos in this calendar.");
        const photos: Photo[] = [];
        for (const file of list) {
          const src = await compress(file);
          check(ctx);
          photos.push({
            id: uid(),
            src,
            alt: file.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " "),
            favorite: false,
          });
        }
        check(ctx);
        update((d) => {
          if (d.photos.length + photos.length > 150)
            throw new Error("Keep up to 150 photos in this calendar.");
          d.photos.push(...photos);
        });
      } catch (error) {
        report(error, ctx);
      }
    },
    [check, context, report, update],
  );
  const setNotionTrackerLink = useCallback((value: string) => {
    const link = value.trim();
    if (link && !notionTrackerId(link)) {
      setNotice("Paste a copied https Notion tracker link, including its page or database ID.");
      return false;
    }
    const saved = update(d => {
      d.profile.referenceLinks = { ...d.profile.referenceLinks, notion: link || undefined };
    });
    if (saved) setNotice(link ? "Tracker link saved. Authorize Notion and import this tracker to sync its tasks." : "Notion syncing paused. Your habits stay in this calendar.");
    return saved;
  }, [update]);
  const connect = useCallback(
    async (provider: "notion" | "pinterest", trackerUrlOverride?: string, isLinkCurrent?: () => boolean) => {
      const ctx = context();
      const connection = connectionVersion.current[provider];
      const controller = new AbortController();
      const stillCurrent = () => {
        check(ctx);
        if (connection !== connectionVersion.current[provider] || (isLinkCurrent && !isLinkCurrent())) throw new StaleOperation();
      };
      try {
        const trackerUrl = trackerUrlOverride ?? current.current.profile.referenceLinks?.notion;
        if (provider === "notion" && !notionTrackerId(trackerUrl))
          throw new Error("Add your Notion tracker link before connecting.");
        stillCurrent();
        if (provider === "notion") notionRequests.current.add(controller);
        const cloud = await cloudContext(ctx);
        stillCurrent();
        const data = await api(
          `/api/connections/${provider}/start`,
          { method: "POST", signal: controller.signal, ...(provider === "notion" ? { body: JSON.stringify({ trackerUrl }) } : {}) },
          cloud,
        );
        stillCurrent();
        window.location.assign(data.url);
        return true;
      } catch (error) {
        if (connection === connectionVersion.current[provider]) report(error, ctx);
        return false;
      } finally {
        notionRequests.current.delete(controller);
      }
    },
    [api, check, cloudContext, context, report],
  );
  const disconnect = useCallback(
    async (provider: "notion" | "pinterest") => {
      const ctx = context();
      try {
        const cloud = await cloudContext(ctx);
        connectionVersion.current[provider]++;
        if (provider === "notion") {
          for (const request of notionRequests.current) request.abort();
          notionRequests.current.clear();
        }
        const trackerUrl = current.current.profile.referenceLinks?.notion;
        const result = await api(`/api/connections/${provider}`, {
          method: "DELETE",
          ...(provider === "notion" ? { body: JSON.stringify({ trackerUrl: notionTrackerId(trackerUrl) ? trackerUrl : undefined }) } : {}),
        }, cloud);
        check(ctx);
        setConnections((prev) => ({ ...prev, [provider]: false }));
        if (provider === "pinterest") {
          setPinterestPins([]);
          setPinterestHasMore(false);
          pinCursor.current = undefined;
          pinBoard.current = "";
        }
        setNotice(
          result.message || `${provider === "notion" ? "Notion" : "Pinterest"} disconnected.`,
        );
      } catch (error) {
        report(error, ctx);
      }
    },
    [api, check, cloudContext, context, report],
  );
  const readNotionTracker = useCallback(
    async (trackerUrl: string, isLinkCurrent: () => boolean, signal?: AbortSignal) => {
      const ctx = context();
      const connection = connectionVersion.current.notion;
      const controller = new AbortController();
      const stillCurrent = () => {
        check(ctx);
        if (connection !== connectionVersion.current.notion || !isLinkCurrent()) throw new StaleOperation();
      };
      if (!notionTrackerId(trackerUrl)) throw new Error("Add your Notion tracker link before importing.");
      if (!connections.notion) throw new Error("Connect Notion before reading this tracker.");
      stillCurrent();
      notionRequests.current.add(controller);
      const abort = () => controller.abort();
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) controller.abort();
      try {
        const cloud = await cloudContext(ctx);
        stillCurrent();
        return await fetchNotionPreview(trackerUrl, body => api("/api/notion/import", {
          method: "POST", signal: controller.signal, body: JSON.stringify(body),
        }, cloud), stillCurrent);
      } finally { signal?.removeEventListener("abort", abort); notionRequests.current.delete(controller); }
    }, [api, check, cloudContext, connections.notion, context],
  );
  const importNotion = useCallback(
    async () => {
      const ctx = context();
      const connection = connectionVersion.current.notion;
      const trackerUrl = current.current.profile.referenceLinks?.notion;
      const trackerId = notionTrackerId(trackerUrl);
      try {
        if (!trackerId || !trackerUrl) throw new Error("Add your Notion tracker link before importing.");
        const result = await readNotionTracker(trackerUrl, () => notionTrackerId(current.current.profile.referenceLinks?.notion) === trackerId);
        const all = result.occurrences;
        check(ctx);
        const imported = update((d) => {
          for (const o of all) {
            const prior = d.occurrences[o.id];
            if (
              prior && (prior.notionSync === "pending" || prior.notionSync === "error")
            ) {
              // Reconfirm the source without discarding locally queued changes.
              prior.notionTrackerId = trackerId;
              continue;
            }
            d.occurrences[o.id] = {
              id: o.id,
              title: o.title,
              date: o.date,
              frequency: o.frequency,
              status:
                prior?.status === "small" && !o.done
                  ? "small"
                  : o.done
                    ? "done"
                    : "todo",
              updatedAt: new Date().toISOString(),
              notionPageId: o.pageId,
              notionDataSourceId: o.dataSourceId,
              notionTrackerId: trackerId,
              notionSync: "synced",
              smallVersion: prior?.smallVersion,
              goalId: prior?.goalId,
            };
          }
        }, false);
        if (!imported) return;
        setNotice(
          `Imported ${all.length} dated habits from Notion. Existing unsynced changes were kept.${result.warnings.length ? " " + result.warnings.join(" ") : ""}`,
        );
      } catch (error) {
        if (connection === connectionVersion.current.notion) report(error, ctx);
      }
    },
    [check, context, readNotionTracker, report, update],
  );
  const syncNotion = useCallback(
    async (retryErrors = true) => {
      const ctx = context();
      const trackerUrl = current.current.profile.referenceLinks?.notion;
      if (
        !readyRef.current ||
        notionBusy.current === ctx.epoch ||
        !connections.notion ||
        !notionTrackerId(trackerUrl)
      )
        return;
      notionBusy.current = ctx.epoch;
      const connection = connectionVersion.current.notion;
      const controller = new AbortController();
      let obtainedCloud = false;
      try {
        const cloud = await cloudContext(ctx);
        obtainedCloud = true;
        notionRequests.current.add(controller);
        const pending = Object.values(current.current.occurrences).filter(
          (o) =>
            matchesNotionTracker(trackerUrl, o) &&
            (o.notionSync === "pending" ||
              (retryErrors && o.notionSync === "error")),
        );
        for (const original of pending) {
          check(ctx);
          if (connection !== connectionVersion.current.notion)
            throw new StaleOperation();
          const o = current.current.occurrences[original.id];
          if (!o || o.updatedAt !== original.updatedAt) continue;
          try {
            await api(
              "/api/notion/complete",
              {
                method: "POST",
                signal: controller.signal,
                body: JSON.stringify({
                  pageId: o.notionPageId,
                  date: o.date,
                  dataSourceId: o.notionDataSourceId,
                  done: o.status === "done",
                  trackerUrl,
                }),
              },
              cloud,
            );
            check(ctx);
            if (connection !== connectionVersion.current.notion)
              throw new StaleOperation();
            if (
              current.current.occurrences[o.id]?.updatedAt === o.updatedAt &&
              current.current.occurrences[o.id]?.status === o.status
            ) {
              const next = structuredClone(current.current);
              next.occurrences[o.id] = {
                ...next.occurrences[o.id],
                notionSync: "synced",
                notionError: undefined,
              };
              generation.current++;
              dirty.current = true;
              commit(next);
              void persist(next, ctx).catch(() => {});
            }
          } catch (error) {
            check(ctx);
            if (connection !== connectionVersion.current.notion) throw new StaleOperation();
            if (error instanceof StaleOperation) throw error;
            if (
              current.current.occurrences[o.id]?.updatedAt === o.updatedAt &&
              current.current.occurrences[o.id]?.status === o.status
            ) {
              const next = structuredClone(current.current);
              next.occurrences[o.id] = {
                ...next.occurrences[o.id],
                notionSync: "error",
                notionError: message(error),
              };
              generation.current++;
              dirty.current = true;
              commit(next);
              void persist(next, ctx).catch(() => {});
            }
            setNotice(
              "Notion needs a retry in Setup. Your local save status is shown separately.",
            );
          }
        }
      } catch (error) {
        report(error, ctx);
      } finally {
        notionRequests.current.delete(controller);
        if (notionBusy.current === ctx.epoch) notionBusy.current = null;
        if (
          obtainedCloud &&
          isCurrent(ctx) &&
          Object.values(current.current.occurrences).some(
            (o) => matchesNotionTracker(current.current.profile.referenceLinks?.notion, o) && o.notionSync === "pending",
          )
        )
          setTimeout(() => {
            if (isCurrent(ctx)) void notionSyncRef.current(false);
          }, 100);
      }
    },
    [
      api,
      check,
      cloudContext,
      commit,
      connections.notion,
      context,
      isCurrent,
      persist,
      report,
    ],
  );
  notionSyncRef.current = syncNotion;
  useEffect(() => {
    if (
      !ready ||
      !connections.notion ||
      !Object.values(state.occurrences).some((o) => matchesNotionTracker(state.profile.referenceLinks?.notion, o) && o.notionSync === "pending")
    )
      return;
    const timer = setTimeout(() => void syncNotion(false), 800);
    return () => clearTimeout(timer);
  }, [state.occurrences, state.profile.referenceLinks?.notion, connections.notion, ready, syncNotion]);
  const loadPinterest = useCallback(
    async (boardId: string, more = false) => {
      const ctx = context();
      if (pinBusy.current === ctx.epoch) return;
      pinBusy.current = ctx.epoch;
      const connection = connectionVersion.current.pinterest;
      try {
        if (!/^\d+$/.test(boardId))
          throw new Error("Use the board ID from your Pinterest connection.");
        const cloud = await cloudContext(ctx);
        setPinterestStatus("Refreshing Pinterest…");
        const cursor =
          more && pinBoard.current === boardId ? pinCursor.current : undefined;
        const params = new URLSearchParams({
          boardId,
          ...(cursor ? { bookmark: cursor } : {}),
        });
        const result = await api(`/api/pinterest/pins?${params}`, {}, cloud);
        check(ctx);
        if (connection !== connectionVersion.current.pinterest)
          throw new StaleOperation();
        if (
          current.current.pinterestBoardId &&
          current.current.pinterestBoardId !== boardId
        )
          throw new StaleOperation();
        pinBoard.current = boardId;
        pinCursor.current = result.bookmark;
        setPinterestHasMore(!!result.bookmark);
        setPinterestPins((previous) => {
          const all = more ? [...previous, ...result.items] : result.items;
          return Array.from(
            new Map<string, PinterestPin>(
              all.map((p: PinterestPin) => [p.id, p]),
            ).values(),
          );
        });
        setPinterestStatus("Pinterest is up to date.");
      } catch (error) {
        if (isCurrent(ctx) && !(error instanceof StaleOperation))
          setPinterestStatus(message(error));
      } finally {
        if (pinBusy.current === ctx.epoch) pinBusy.current = null;
      }
    },
    [api, check, cloudContext, context, isCurrent],
  );
  const photoUrl = (photo: Photo) => {
    const src = photo.src.startsWith("asset:")
      ? (state.assets?.[photo.src.slice(6)] ?? "")
      : photo.src;
    return src.startsWith("storage:") ? urls[src] || "" : src;
  };
  return {
    ready,
    guestPlanChoice,
    chooseGuestPlan,
    accountKey: () => key.current,
    state,
    update,
    saveStatus,
    retrySave,
    saveFailed: /Not saved|needs attention|backup failed/.test(saveStatus),
    notice,
    clearNotice: () => setNotice(""),
    undo,
    canUndo,
    cloudConfigured: !!supabase,
    user,
    signingIn,
    signIn,
    signOut,
    sync,
    flush,
    exportData,
    importData,
    addPhotos,
    photoUrl,
    connect,
    disconnect,
    connections,
    notionTrackerLink: notionTrackerId(state.profile.referenceLinks?.notion) ? state.profile.referenceLinks!.notion!.trim() : null,
    setNotionTrackerLink,
    importNotion,
    readNotionTracker,
    syncNotion,
    loadPinterest,
    pinterestPins,
    pinterestHasMore,
    pinterestStatus,
    conflict,
    loadCloud,
  };
}
