'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { usePlanner } from './use-planner';
import { applyOnboardingDraft, createOnboardingDraft, displayPalette, openingDate, type OnboardingDraft, validateDraftStep } from './onboarding';
import { readDraft, removeDraft, writeDraft } from './onboarding-store';
import { compressPhoto } from './photo-files';
import { localDate, uid } from './domain';
import { extractPlanningFile, parsePlanningText } from './planning-import';
import type { Photo } from './types';
import { notionTrackerId } from './notion-tracker';
import { stageNotionImport } from './onboarding-notion';
import type { NotionPreview } from './notion-import';

type Planner = ReturnType<typeof usePlanner>;
const message = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong. Please try again.';
const normal = (s: string) => s.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
export function useOnboarding(planner: Planner, onFinish: (date: string) => void) {
  const [draft, setDraftState] = useState<OnboardingDraft>(createOnboardingDraft);
  const current = useRef(draft);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [saveStatus, setSaveStatus] = useState('Opening your draft…');
  const [providers, setProviders] = useState({ notion: false, pinterest: false });
  const [notionPreview, setNotionPreview] = useState<NotionPreview | null>(null);
  const notionRequest = useRef<AbortController | null>(null);
  const notionVersion = useRef(0);
  const key = planner.user ? `user:${planner.user.id}` : 'guest';
  const context = useRef(0);
  const storageKey = useRef(key);
  const finishing = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const writes = useRef(0);
  const pending = useRef(false);
  const failed = useRef(false);
  const readyRef = useRef(false);
  const plannerRef = useRef(planner);
  plannerRef.current = planner;
  const enqueue = useCallback((value: OnboardingDraft) => {
    const generation = ++writes.current;
    const token = context.current;
    pending.current = true;
    setSaveStatus('Saving draft…');
    const snapshot = structuredClone(value);
    const targetKey = storageKey.current;
    const task = queue.current.catch(() => {}).then(() => writeDraft(targetKey, snapshot));
    queue.current = task;
    void task.then(() => {
      if (token === context.current && generation === writes.current) {
        pending.current = false; failed.current = false; setSaveStatus('Draft saved in this browser');
      }
    }, e => {
      if (token === context.current && generation === writes.current) {
        pending.current = false; failed.current = true; setSaveStatus('Draft not saved'); setError(message(e));
      }
    });
    return task;
  }, [key]);
  const setDraft = useCallback((recipe: (d: OnboardingDraft) => void) => {
    if (!readyRef.current || finishing.current) return;
    const next = structuredClone(current.current);
    recipe(next);
    if (next.goals.length > 100 || next.habits.length > 2000 || next.photos.length > 150 || next.documents.length > 200) {
      setError('This draft is full. Keep up to 100 goals, 2,000 habits, 150 photos, and 200 documents. Remove something before adding more.');
      return;
    }
    if (notionTrackerId(next.references.notion) !== notionTrackerId(current.current.references.notion)) {
      notionVersion.current++;
      notionRequest.current?.abort();
      setNotionPreview(null);
      delete next.notionImport;
      delete next.notionImportSkipped;
    }
    current.current = next;
    setDraftState(next);
    void enqueue(next);
  }, [enqueue]);
  useEffect(() => {
    const token = ++context.current;
    readyRef.current = false; setReady(false); setBusy(''); setError('');
    notionVersion.current++; notionRequest.current?.abort(); setNotionPreview(null);
    void (async () => {
      try {
        await queue.current.catch(() => {});
        const handoff = sessionStorage.getItem('fyn-onboarding-auth');
        const active = localStorage.getItem(`fyn-onboarding-active:${key}`);
        let targetKey = handoff?.startsWith('handoff:') ? handoff : active?.startsWith('handoff:') ? active : key;
        let saved = await readDraft(targetKey);
        if (token !== context.current) return;
        if (!saved && targetKey !== key) { targetKey = key; saved = await readDraft(key); }
        if (token !== context.current) return;
        storageKey.current = targetKey;
        if (targetKey !== key) localStorage.setItem(`fyn-onboarding-active:${key}`, targetKey);
        if (handoff) sessionStorage.removeItem('fyn-onboarding-auth');
        const p = plannerRef.current;
        const value = saved && !saved.completed ? saved : createOnboardingDraft(localDate(new Date(), p.state.profile.timezone));
        if (!saved || saved.completed) {
          value.palette = p.state.profile.palette || value.palette;
          value.timezone = p.state.profile.timezone || value.timezone;
          value.photoCount = p.state.profile.photoCount;
          if (p.user) value.saving = 'cloud';
        }
        value.palette = displayPalette(value.palette);
        current.current = value; setDraftState(value);
        pending.current = false; failed.current = false;
        readyRef.current = true; setReady(true); setSaveStatus(saved ? 'Draft saved in this browser' : 'Your draft stays in this browser');
      } catch (e) {
        if (token === context.current) { setError(message(e)); setSaveStatus('Draft storage unavailable'); }
      }
    })();
    return () => { context.current++; readyRef.current = false; notionVersion.current++; notionRequest.current?.abort(); };
  }, [key]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/setup', { signal: controller.signal }).then(r => r.ok ? r.json() : null).then(data => {
      if (data) setProviders({ notion: data.notion === true, pinterest: data.pinterest === true });
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => { if (pending.current || failed.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, []);
  const run = useCallback(async (label: string, task: () => Promise<void>) => {
    setBusy(label); setError('');
    const token = context.current;
    try { await task(); return token === context.current; } catch (e) { if (token === context.current) setError(message(e)); return false; }
    finally { if (token === context.current) setBusy(''); }
  }, []);
  const saveLater = useCallback(async () => {
    return run('Saving draft', async () => {
      const token = context.current;
      await enqueue(current.current);
      if (token !== context.current) return;
      setSaveStatus('Draft saved in this browser. You can close this page and return here.');
    });
  }, [enqueue, run]);
  const prepareConnection = useCallback(async () => {
    return run('Saving before connecting', async () => {
      const token = context.current;
      await enqueue(current.current);
      if (token !== context.current || planner.accountKey() !== key) throw new Error('Your account changed. Reopen your draft before connecting.');
      sessionStorage.setItem('fyn-onboarding-return', 'setup');
    });
  }, [enqueue, key, planner, run]);
  const connectNotion = useCallback(async () => {
    await run('Opening Notion', async () => {
      const trackerUrl = current.current.references.notion.trim();
      const trackerId = notionTrackerId(trackerUrl);
      if (!trackerId) throw new Error('Add a valid Notion tracker link first.');
      if (!providers.notion) throw new Error('Notion is not configured for this calendar yet. You can upload a tracker export or paste a list meanwhile.');
      if (!planner.user) throw new Error('Sign in to connect your private Notion tracker.');
      const token = context.current;
      const version = notionVersion.current;
      const isCurrent = () => readyRef.current && context.current === token && notionVersion.current === version && planner.accountKey() === key && notionTrackerId(current.current.references.notion) === trackerId;
      await enqueue(current.current);
      if (!isCurrent()) throw new Error('Your tracker or account changed. Reopen this step before connecting.');
      sessionStorage.setItem('fyn-onboarding-return', 'setup');
      const opened = await planner.connect('notion', trackerUrl, isCurrent);
      if (!opened && isCurrent()) {
        sessionStorage.removeItem('fyn-onboarding-return');
        throw new Error('Notion could not open. Check the connection message and try again; your draft is saved.');
      }
    });
  }, [enqueue, key, planner, providers.notion, run]);
  const previewNotion = useCallback(async () => {
    const trackerUrl = current.current.references.notion.trim();
    const trackerId = notionTrackerId(trackerUrl);
    const token = context.current;
    const version = ++notionVersion.current;
    notionRequest.current?.abort();
    const controller = new AbortController();
    notionRequest.current = controller;
    setNotionPreview(null);
    await run('Reading your Notion tracker', async () => {
      if (!trackerId) throw new Error('Add a valid Notion tracker link first.');
      const isCurrent = () => readyRef.current && context.current === token && notionVersion.current === version && planner.accountKey() === key && notionTrackerId(current.current.references.notion) === trackerId;
      try {
        const preview = await planner.readNotionTracker(trackerUrl, isCurrent, controller.signal);
        if (!isCurrent()) return;
        // Validate dates and provenance before showing any selectable rows.
        stageNotionImport(trackerUrl, preview.occurrences, preview.warnings);
        setNotionPreview(preview);
      } catch (e) { if (isCurrent()) throw e; }
    });
  }, [key, planner, run]);
  const confirmNotionImport = useCallback((selectedIds: string[]) => {
    if (!notionPreview || !readyRef.current || planner.accountKey() !== key ||
      notionTrackerId(notionPreview.trackerUrl) !== notionTrackerId(current.current.references.notion)) {
      setError('Your tracker changed. Read it again before adding these tasks.'); return;
    }
    if (!selectedIds.length) { setError('Choose at least one task to add, or continue without importing.'); return; }
    try {
      const staged = stageNotionImport(notionPreview.trackerUrl, notionPreview.occurrences, notionPreview.warnings, current.current.notionImport);
      const selected = new Set(selectedIds);
      staged.occurrences.forEach(row => { row.enabled = selected.has(row.id); });
      if (!staged.occurrences.some(row => row.enabled)) throw new Error('Choose tasks from the current preview.');
      setDraft(d => { d.notionImport = staged; d.notionImportSkipped = false; if (planner.user) d.saving = 'cloud'; });
      setNotionPreview(null); setError('');
    } catch (e) { setError(message(e)); }
  }, [key, notionPreview, planner, setDraft]);
  const importText = useCallback((text: string, name = 'Pasted notes', reprocess = false) => {
    if (!text.trim()) { setError('Paste the notes you want to bring into your plan.'); return; }
    if (text.length > 500_000) { setError('Use up to 500,000 characters at a time.'); return; }
    try {
      const parsed = parsePlanningText(text);
      setDraft(d => {
        if (!reprocess && text === d.pendingNotes && name === 'Pasted planning notes') {
          delete d.pendingNotes;
          delete d.intakeTab;
        }
        const existing = d.documents.some(doc => doc.name === name && doc.text === text);
        if (existing && !reprocess) return;
        if (!existing) d.documents.push({ id: uid(), name, text });
        d.goals = d.goals.filter(g => g.title.trim());
        const goalIds = new Map<string, string>();
        for (const goal of parsed.goals) {
          const old = d.goals.find(g => normal(g.title) === normal(goal.title));
          goalIds.set(goal.id, old?.id || goal.id);
          if (!old) d.goals.push(goal);
        }
        for (const habit of parsed.habits) {
          const goalId = habit.goalId ? goalIds.get(habit.goalId) : undefined;
          const matches = d.habits.filter(h => normal(h.title) === normal(habit.title) && h.goalId === goalId);
          const same = matches.some(h => h.frequency === habit.frequency && h.monthDay === habit.monthDay &&
            h.weeklyTarget === habit.weeklyTarget && [...h.weekdays].sort().join() === [...habit.weekdays].sort().join() &&
            normal(h.cue || '') === normal(habit.cue || '') && normal(h.smallVersion || '') === normal(habit.smallVersion || ''));
          if (!same) {
            d.habits.push({ ...habit, id: d.habits.some(h => h.id === habit.id) ? uid() : habit.id, goalId, enabled: true });
            if (matches.length) d.warnings.push(`“${habit.title}” has different details in your notes. Both versions are here so you can choose what to keep.`);
          }
        }
        if (parsed.goals.length || parsed.habits.length) d.warnings = d.warnings.filter(w => !w.startsWith('No explicit goal or habit lists were found.'));
        d.warnings = [...new Set([...d.warnings, ...parsed.warnings])];
      });
    } catch (e) { setError(message(e)); }
  }, [setDraft]);
  const preparePhotos = useCallback(async (files: File[], token: number) => {
    if (current.current.photos.length + files.length > 150) throw new Error('Keep up to 150 photos in your calendar.');
    const photos: Photo[] = [];
    for (const file of files) {
      const src = await compressPhoto(file);
      if (token !== context.current) return;
      photos.push({ id: uid(), src, alt: file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '), favorite: false });
    }
    if (token === context.current) setDraft(d => { d.photos.push(...photos); });
  }, [setDraft]);
  const addPhotos = useCallback(async (files: File[]) => {
    await run('Preparing photos', () => preparePhotos(files, context.current));
  }, [preparePhotos, run]);
  const importFiles = useCallback(async (files: File[]) => {
    await run('Reading your files', async () => {
      const token = context.current;
      const errors: string[] = [];
      for (const file of files) {
        try {
          if (['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) await preparePhotos([file], token);
          else {
            const doc = await extractPlanningFile(file);
            if (token !== context.current) return;
            importText(doc.text, doc.name);
          }
        } catch (e) { errors.push(`${file.name}: ${message(e)}`); }
      }
      if (errors.length) throw new Error(errors.join('\n'));
    });
  }, [importText, preparePhotos, run]);
  const signIn = useCallback(async () => {
    await run('Opening sign-in', async () => {
      if (!planner.cloudConfigured) throw new Error('Cloud saving is unavailable in this local preview. You can use this browser.');
      const token = context.current;
      await enqueue(current.current);
      if (token !== context.current || planner.accountKey() !== key) throw new Error('Your account changed. Reopen the draft before signing in.');
      const handoffKey = `handoff:${uid()}`;
      await writeDraft(handoffKey, current.current);
      if (token !== context.current || planner.accountKey() !== key) throw new Error('Your account changed. Reopen the draft before signing in.');
      sessionStorage.setItem('fyn-onboarding-auth', handoffKey);
      if (!await planner.signIn()) { sessionStorage.removeItem('fyn-onboarding-auth'); throw new Error('Sign-in could not open. Your draft is still saved here.'); }
    });
  }, [enqueue, key, planner.cloudConfigured, planner.signIn, run]);
  const finish = useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    try { await run('Saving your calendar', async () => {
      const token = context.current;
      const check = () => { if (token !== context.current || planner.accountKey() !== key) throw new Error('Your account changed. Reopen your draft before continuing.'); };
      check();
      const value = structuredClone(current.current);
      // A quick-start draft can cross from a guest browser to an existing
      // account. It has no controls for changing that account's preferences.
      if (value.step === 'welcome' && !value.path && planner.state.profile.onboarded) {
        const { photoCount, palette, timezone } = planner.state.profile;
        value.photoCount = photoCount;
        value.palette = displayPalette(palette);
        value.timezone = timezone || value.timezone;
      }
      const errors = validateDraftStep(value, 'save');
      if (errors.length) throw new Error(errors.join('\n'));
      await enqueue(value);
      check();
      if (value.saving === 'cloud' && !planner.user) {
        if (!planner.cloudConfigured) throw new Error('Cloud saving is unavailable here. Choose This browser to continue.');
        const handoffKey = `handoff:${uid()}`;
        await writeDraft(handoffKey, value);
        check();
        sessionStorage.setItem('fyn-onboarding-auth', handoffKey);
        if (!await planner.signIn()) { sessionStorage.removeItem('fyn-onboarding-auth'); throw new Error('Sign-in could not open. Please try again.'); }
        return;
      }
      if (value.saving === 'browser' && planner.user) {
        // Sign out before writing a browser-only plan, so automatic cloud saves cannot upload it.
        const handoffKey = `handoff:${uid()}`;
        await writeDraft(handoffKey, value);
        check();
        sessionStorage.setItem('fyn-onboarding-auth', handoffKey);
        if (!await planner.signOut()) { sessionStorage.removeItem('fyn-onboarding-auth'); throw new Error('Could not switch to browser-only saving. Resolve the cloud save first.'); }
        return;
      }
      if (planner.conflict) throw new Error('Your account has conflicting changes. Resolve those in Setup before adding this plan.');
      check();
      // Importing (or undoing an import) must never queue a Notion checkbox write.
      const success = planner.update(state => applyOnboardingDraft(state, value), false, key);
      if (!success) throw new Error('The plan could not be saved. Check its details and try again.');
      await planner.flush(value.saving === 'cloud', key);
      check();
      await queue.current;
      check();
      const completedKey = storageKey.current;
      await removeDraft(completedKey);
      check();
      if (localStorage.getItem(`fyn-onboarding-active:${key}`) === completedKey) localStorage.removeItem(`fyn-onboarding-active:${key}`);
      onFinish(openingDate(value));
    }); } finally { finishing.current = false; }
  }, [enqueue, key, onFinish, planner, run]);
  return { draft, setDraft, ready, saveStatus, error, setError, busy, saveLater, prepareConnection, finish, signIn, addPhotos, importFiles, importText, providers, notionPreview, connectNotion, previewNotion, confirmNotionImport,
    isCurrentNotionLink: (value: string) => readyRef.current && !!notionTrackerId(value) && notionTrackerId(current.current.references.notion) === notionTrackerId(value),
    existingPlan: planner.state.profile.onboarded,
  };
}
