'use client';

import React, { useEffect, useMemo, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Target,
  Plus,
  X,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  Workflow,
  ListChecks,
  ClipboardCheck,
  Trash2,
  ChevronRight,
  ChevronDown,
  BookText,
  Coins,
  Sparkles,
  Zap,
  Check,
} from 'lucide-react';
import { JournalStore, Goal, JournalSection } from '@/lib/journal';
import GoalHeadline from '@/components/GoalHeadline';
import { getMockUser } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import {
  Actionable,
  ActionableCadence,
  Difficulty,
  GoalSystem,
  ProofType,
  Track,
  computeBounty,
  CADENCE_LABEL,
  PROOF_LABEL,
  PROOF_HINT,
  isGoalOnboarded,
  normalizeTracks,
  isDefaultOnlyTracks,
  DEFAULT_TRACK_ID,
  DEFAULT_TRACK_TITLE,
} from '@/lib/actionables';

/* ------------------------------------------------------------------
   Onboarding wizard — WELCOME → GOALS → per goal: CALIBRATE (system
   diagnosis) → ACTIONABLES → CHECKPOINT → REVIEW. Calibration and
   defining actionables are distinct phases in the phase map.
   Redesigned for orientation + speed:
   a persistent phase map, plain-language coaching, progressive
   disclosure on the dense actionable config, smart defaults, and a
   sticky nav so the player is never lost or blocked.
------------------------------------------------------------------ */

function slugifyLocal(title: string): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return base || `item-${Math.random().toString(36).slice(2, 8)}`;
}

function uniqueIdLocal(base: string, existingIds: Set<string>): string {
  let id = base;
  let n = 2;
  while (existingIds.has(id)) {
    id = `${base}-${n}`;
    n++;
  }
  existingIds.add(id);
  return id;
}

interface GoalDraft {
  id: string;
  title: string;
  isNew: boolean;
  system: GoalSystem;
  /** Sub-areas of the goal; simple goals keep the single default track. */
  tracks: Track[];
}

function defaultTrack(): Track {
  return { id: DEFAULT_TRACK_ID, title: DEFAULT_TRACK_TITLE, actionables: [] };
}

function draftActionables(d: GoalDraft): Actionable[] {
  return d.tracks.flatMap((t) => t.actionables);
}

/** Starter goals a first-timer can add in one tap instead of typing. */
const STARTER_GOALS = ['Sleep early', 'Deep work', 'Exercise', 'Read daily', 'Learn a skill', 'Eat clean'];

/**
 * Mirror a goal's tracks into its journal sections so each track gets its own
 * place to write (and journal-proof actionables have somewhere to point).
 * Renamed tracks rename their section; deleted tracks leave the section (and
 * its entries) untouched. Goals with only the auto default track stay as-is.
 */
function syncTrackSections(sections: JournalSection[], tracks: Track[]): JournalSection[] {
  if (isDefaultOnlyTracks(tracks)) return sections;
  const next = [...sections];
  for (const t of tracks) {
    const sectionId = `track-${t.id}`;
    const idx = next.findIndex((s) => s.id === sectionId);
    if (idx >= 0) next[idx] = { ...next[idx], title: t.title };
    else next.push({ id: sectionId, title: t.title, entries: [] });
  }
  return next;
}

type Step =
  | { kind: 'welcome' }
  | { kind: 'goals' }
  | { kind: 'system'; idx: number }
  | { kind: 'actions'; idx: number }
  | { kind: 'checkpoint'; idx: number } // after a goal is calibrated: add more or continue?
  | { kind: 'review' };

/**
 * Macro phases shown in the persistent phase map. Calibration (diagnosing the
 * system) and defining actionables are separate phases — a goal can be
 * calibrated without yet having actionables, and vice versa.
 */
const PHASES = [
  { key: 'welcome', label: 'Welcome', icon: Sparkles },
  { key: 'goals', label: 'Goals', icon: Target },
  { key: 'calibrate', label: 'Calibrate', icon: Workflow },
  { key: 'actionables', label: 'Actionables', icon: ListChecks },
  { key: 'review', label: 'Review', icon: ClipboardCheck },
] as const;

function phaseIndexFor(step: Step): number {
  switch (step.kind) {
    case 'welcome':
      return 0;
    case 'goals':
      return 1;
    case 'system':
      return 2; // Calibrate — system diagnosis only
    case 'actions':
    case 'checkpoint':
      return 3; // Actionables — defining actionables (and the goal-done hub)
    case 'review':
      return 4;
  }
}

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
const CADENCES: ActionableCadence[] = ['daily', 'weekly', 'one-off'];
const PROOFS: ProofType[] = ['note', 'check', 'journal'];

function emptyActionable(existingIds: Set<string>): Actionable {
  return {
    id: uniqueIdLocal(`act-${Math.random().toString(36).slice(2, 7)}`, existingIds),
    title: '',
    cadence: 'daily',
    proofType: 'note',
    difficulty: 'medium',
    estMinutes: 15,
    bounty: computeBounty('medium', 15, 'daily'),
    completions: [],
    createdAt: new Date().toISOString(),
  };
}

function OnboardingInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const focusGoalId = searchParams.get('goal');

  const [isLoading, setIsLoading] = useState(true);
  const [store, setStore] = useState<JournalStore | null>(null);
  const [drafts, setDrafts] = useState<GoalDraft[]>([]);
  const [step, setStep] = useState<Step>({ kind: 'welcome' });
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // Actionable ids whose full config grid is expanded (progressive disclosure).
  const [expandedActs, setExpandedActs] = useState<Set<string>>(new Set());
  const [showExample, setShowExample] = useState(false);
  // Single-goal edit mode (?goal=id): skip goal list, return to review after the goal's steps.
  const [singleGoalMode, setSingleGoalMode] = useState(false);

  useEffect(() => {
    if (!getMockUser()) {
      router.replace('/login');
      return;
    }
    async function load() {
      try {
        const res = await apiFetch('/api/journal');
        const data = await res.json();
        if (data.success) {
          const s: JournalStore = data.store;
          setStore(s);
          const d: GoalDraft[] = s.goals.map((g) => {
            const tracks = normalizeTracks(g);
            return {
              id: g.id,
              title: g.title,
              isNew: false,
              system: g.system ?? { current: '', flaw: '', fix: '' },
              tracks: tracks.length > 0 ? tracks : [defaultTrack()],
            };
          });
          setDrafts(d);
          if (focusGoalId) {
            const idx = d.findIndex((g) => g.id === focusGoalId);
            if (idx >= 0) {
              setSingleGoalMode(true);
              setStep({ kind: 'system', idx });
            }
          } else if (s.goals.length > 0) {
            // Returning player with existing goals — skip the welcome primer.
            setStep({ kind: 'goals' });
          }
        }
      } catch (err) {
        console.error('Failed to load journal store', err);
      } finally {
        setIsLoading(false);
      }
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Smart default: entering a goal's actionables with nothing there seeds one
  // filled-in row so the step is never a blank canvas.
  const seedActionableIfEmpty = (idx: number) => {
    setDrafts((prev) => {
      const d = prev[idx];
      if (!d) return prev;
      if (d.tracks.some((t) => t.actionables.length > 0)) return prev;
      const ids = new Set(draftActionables(d).map((a) => a.id));
      const trackId = d.tracks[0].id;
      return prev.map((dd, i) =>
        i === idx
          ? { ...dd, tracks: dd.tracks.map((t) => (t.id === trackId ? { ...t, actionables: [...t.actionables, emptyActionable(ids)] } : t)) }
          : dd
      );
    });
  };

  const updateDraft = (idx: number, patch: Partial<GoalDraft>) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const handleAddGoal = (titleArg?: string) => {
    const title = (titleArg ?? newGoalTitle).trim();
    if (!title) return;
    const existingIds = new Set(drafts.map((d) => d.id));
    if (drafts.some((d) => d.title.trim().toLowerCase() === title.toLowerCase())) {
      if (!titleArg) setNewGoalTitle('');
      return;
    }
    const id = uniqueIdLocal(slugifyLocal(title), existingIds);
    setDrafts((prev) => [
      ...prev,
      { id, title, isNew: true, system: { current: '', flaw: '', fix: '' }, tracks: [defaultTrack()] },
    ]);
    if (!titleArg) setNewGoalTitle('');
  };

  const handleRemoveGoal = (idx: number) => {
    const d = drafts[idx];
    if (!d.isNew) return; // existing goals are only removable from the journal itself
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  // ---- Track & actionable editing ----
  const updateTracks = (goalIdx: number, fn: (tracks: Track[]) => Track[]) => {
    setDrafts((prev) => prev.map((d, i) => (i === goalIdx ? { ...d, tracks: fn(d.tracks) } : d)));
  };

  const addTrack = (goalIdx: number) => {
    updateTracks(goalIdx, (tracks) => {
      const ids = new Set(tracks.map((t) => t.id));
      const id = uniqueIdLocal(`trk-${Math.random().toString(36).slice(2, 7)}`, ids);
      return [...tracks, { id, title: '', actionables: [] }];
    });
  };

  const removeTrack = (goalIdx: number, trackId: string) => {
    updateTracks(goalIdx, (tracks) => {
      const next = tracks.filter((t) => t.id !== trackId);
      return next.length > 0 ? next : [defaultTrack()];
    });
  };

  const updateTrackTitle = (goalIdx: number, trackId: string, title: string) => {
    updateTracks(goalIdx, (tracks) => tracks.map((t) => (t.id === trackId ? { ...t, title } : t)));
  };

  const updateActionable = (goalIdx: number, trackId: string, actId: string, patch: Partial<Actionable>) => {
    updateTracks(goalIdx, (tracks) =>
      tracks.map((t) => {
        if (t.id !== trackId) return t;
        return {
          ...t,
          actionables: t.actionables.map((a) => {
            if (a.id !== actId) return a;
            const next = { ...a, ...patch };
            next.bounty = computeBounty(next.difficulty, next.estMinutes, next.cadence);
            return next;
          }),
        };
      })
    );
  };

  const addActionable = (goalIdx: number, trackId: string) => {
    setDrafts((prev) =>
      prev.map((d, i) => {
        if (i !== goalIdx) return d;
        // Actionable ids stay unique across the whole goal so reward keys never collide.
        const ids = new Set(draftActionables(d).map((a) => a.id));
        return {
          ...d,
          tracks: d.tracks.map((t) => (t.id === trackId ? { ...t, actionables: [...t.actionables, emptyActionable(ids)] } : t)),
        };
      })
    );
  };

  const removeActionable = (goalIdx: number, trackId: string, actId: string) => {
    updateTracks(goalIdx, (tracks) =>
      tracks.map((t) => (t.id === trackId ? { ...t, actionables: t.actionables.filter((a) => a.id !== actId) } : t))
    );
  };

  const toggleExpanded = (actId: string) => {
    setExpandedActs((prev) => {
      const next = new Set(prev);
      if (next.has(actId)) next.delete(actId);
      else next.add(actId);
      return next;
    });
  };

  // ---- Navigation ----
  const goNextFromGoals = () => {
    if (drafts.length === 0) return;
    setStep({ kind: 'system', idx: 0 });
  };

  const goNext = () => {
    if (step.kind === 'system') {
      seedActionableIfEmpty(step.idx);
      setStep({ kind: 'actions', idx: step.idx });
    } else if (step.kind === 'actions') {
      if (singleGoalMode) setStep({ kind: 'review' });
      else setStep({ kind: 'checkpoint', idx: step.idx });
    }
  };

  const goBack = () => {
    if (step.kind === 'goals') {
      setStep({ kind: 'welcome' });
    } else if (step.kind === 'system') {
      if (singleGoalMode) setStep({ kind: 'review' });
      else if (step.idx === 0) setStep({ kind: 'goals' });
      else setStep({ kind: 'checkpoint', idx: step.idx - 1 });
    } else if (step.kind === 'actions') {
      setStep({ kind: 'system', idx: step.idx });
    } else if (step.kind === 'checkpoint') {
      setStep({ kind: 'actions', idx: step.idx });
    } else if (step.kind === 'review') {
      if (drafts.length > 0) setStep({ kind: 'checkpoint', idx: drafts.length - 1 });
      else setStep({ kind: 'goals' });
    }
  };

  // Checkpoint: add a brand-new goal and jump straight into calibrating it.
  const handleAddGoalAndCalibrate = () => {
    const title = newGoalTitle.trim();
    if (!title) return;
    const existingIds = new Set(drafts.map((d) => d.id));
    const id = uniqueIdLocal(slugifyLocal(title), existingIds);
    const nextIdx = drafts.length;
    setDrafts((prev) => [
      ...prev,
      { id, title, isNew: true, system: { current: '', flaw: '', fix: '' }, tracks: [defaultTrack()] },
    ]);
    setNewGoalTitle('');
    setStep({ kind: 'system', idx: nextIdx });
  };

  // ---- Save ----
  const handleFinish = async () => {
    if (!store) return;
    setIsSaving(true);
    setSaveError('');
    try {
      const existingById = new Map(store.goals.map((g) => [g.id, g]));
      const goals: Goal[] = drafts.map((d) => {
        const existing = existingById.get(d.id);
        // Drop blank-title actionables; drop tracks left with nothing in them
        // (untitled ones vanish, titled ones survive as planned structure).
        const cleanTracks = d.tracks
          .map((t) => ({
            ...t,
            title: t.title.trim() || DEFAULT_TRACK_TITLE,
            actionables: t.actionables
              .filter((a) => a.title.trim())
              .map((a) => ({ ...a, title: a.title.trim() })),
          }))
          .filter((t) => t.actionables.length > 0 || t.title.trim() !== DEFAULT_TRACK_TITLE || d.tracks.length === 1);
        const baseSections = existing?.sections ?? [];
        return {
          id: d.id,
          title: d.title,
          sections: syncTrackSections(baseSections, cleanTracks),
          system: d.system,
          tracks: cleanTracks,
        };
      });
      // Keep any store goals that were somehow not in drafts (safety net).
      const draftIds = new Set(drafts.map((d) => d.id));
      store.goals.forEach((g) => {
        if (!draftIds.has(g.id)) goals.push(g);
      });

      const res = await apiFetch('/api/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store: { goals }, createBackupFlag: true }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Save failed');

      // One-time onboarding bounty.
      apiFetch('/api/gamification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rewardKey: 'onboarding-complete', xp: 50 }),
      }).catch(() => {});

      router.push('/dashboard');
    } catch (err) {
      console.error(err);
      setSaveError('Failed to save. Try again.');
      setIsSaving(false);
    }
  };

  // ---- Derived ----
  const activePhase = phaseIndexFor(step);
  const current = step.kind === 'system' || step.kind === 'actions' ? drafts[step.idx] : null;
  // The goal currently in focus across the Calibrate/Actionables/Checkpoint steps.
  const activeGoalIdx = step.kind === 'system' || step.kind === 'actions' || step.kind === 'checkpoint' ? step.idx : null;

  // Sticky-footer navigation config, derived from the current step.
  const nav = useMemo(() => {
    switch (step.kind) {
      case 'welcome':
        return { back: false, primary: { label: 'Begin calibration', onClick: () => setStep({ kind: 'goals' }), disabled: false, gold: false } };
      case 'goals':
        return { back: true, primary: { label: 'Diagnose systems', onClick: goNextFromGoals, disabled: drafts.length === 0, gold: false } };
      case 'system':
        return { back: true, primary: { label: 'Define actionables', onClick: goNext, disabled: false, gold: false } };
      case 'actions':
        return { back: true, primary: { label: singleGoalMode ? 'Review' : 'Goal done', onClick: goNext, disabled: false, gold: false } };
      case 'checkpoint': {
        // If goals remain uncalibrated, the primary CTA advances to the next
        // goal — otherwise the "next" button muscle-memory skips them to review.
        const nextIdx = step.idx + 1 < drafts.length ? step.idx + 1 : null;
        if (nextIdx !== null) {
          return { back: true, primary: { label: `Calibrate next goal (${nextIdx + 1}/${drafts.length})`, onClick: () => setStep({ kind: 'system', idx: nextIdx }), disabled: false, gold: false } };
        }
        return { back: true, primary: { label: 'Continue to review', onClick: () => setStep({ kind: 'review' }), disabled: false, gold: false } };
      }
      case 'review':
        return { back: true, primary: { label: isSaving ? 'Saving…' : 'Activate system · +50 XP', onClick: handleFinish, disabled: isSaving, gold: true } };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, drafts.length, singleGoalMode, isSaving]);

  if (isLoading) {
    return (
      <div data-ui="onboarding-loading" className="flex flex-col items-center justify-center bg-void text-muted gap-4 h-screen">
        <RefreshCw className="w-8 h-8 animate-spin text-glow" />
        <p className="font-mono text-xs uppercase tracking-[0.25em]">Loading calibration…</p>
      </div>
    );
  }

  return (
    <div data-ui="onboarding-screen" className="h-screen bg-void text-ink flex flex-col overflow-hidden">
      {/* Top bar */}
      <header data-ui="onboarding-topbar" className="h-16 flex items-center justify-between px-4 sm:px-6 border-b border-line bg-void2/70 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-3">
          <div className="chamfer-sm w-8 h-8 border border-glow/70 flex items-center justify-center text-glow led">
            <BookText className="w-4 h-4" />
          </div>
          <div>
            <h1 className="font-display text-lg font-semibold tracking-[0.08em] uppercase leading-none">
              <span className="text-glow glow-text">RE</span>FLECT
            </h1>
            <p className="label mt-1">System · Calibration</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span className="font-mono text-[11px] text-ink2 tracking-wider uppercase hidden sm:inline">
            {PHASES[activePhase].label}
            {activeGoalIdx !== null && drafts.length > 0 && (
              <span className="text-muted"> · Goal {activeGoalIdx + 1}/{drafts.length}</span>
            )}
          </span>
          <div className="seg-track w-28 h-1.5 hidden sm:flex" aria-hidden>
            {Array.from({ length: 10 }).map((_, i) => (
              <span key={i} className={`seg-cell ${i < Math.round(((activePhase + 1) / PHASES.length) * 10) ? 'on' : ''}`} />
            ))}
          </div>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* ---- Persistent phase map (desktop) ---- */}
        <aside data-ui="onboarding-phasemap" className="hidden lg:flex flex-col w-60 shrink-0 border-r border-line bg-void2/40 px-5 py-8 gap-1">
          <div className="label mb-3">Calibration map</div>
          {PHASES.map((p, i) => {
            const Icon = p.icon;
            const state = i < activePhase ? 'done' : i === activePhase ? 'active' : 'todo';
            const clickable = i < activePhase; // only allow jumping backward
            return (
              <button
                key={p.key}
                data-ui={`onboarding-phase-${p.key}`}
                disabled={!clickable}
                onClick={() => {
                  if (p.key === 'welcome') setStep({ kind: 'welcome' });
                  else if (p.key === 'goals') setStep({ kind: 'goals' });
                  else if (p.key === 'calibrate') setStep({ kind: 'system', idx: activeGoalIdx ?? 0 });
                  else if (p.key === 'actionables') setStep({ kind: 'actions', idx: activeGoalIdx ?? 0 });
                }}
                className={`group flex items-center gap-3 px-3 py-2.5 border-l-2 text-left transition ${
                  state === 'active'
                    ? 'border-glow bg-glow/[0.07] text-ink'
                    : state === 'done'
                    ? 'border-glow/40 text-ink2 hover:bg-glow/[0.04]'
                    : 'border-line text-muted'
                } ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <span
                  className={`w-6 h-6 flex items-center justify-center chamfer-sm border shrink-0 ${
                    state === 'active'
                      ? 'border-glow/70 text-glow led'
                      : state === 'done'
                      ? 'border-glow/40 text-glow bg-glow/10'
                      : 'border-line text-muted'
                  }`}
                >
                  {state === 'done' ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                </span>
                <span className="flex flex-col min-w-0">
                  <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted">Phase 0{i + 1}</span>
                  <span className="text-[13px] font-medium tracking-wide truncate">{p.label}</span>
                </span>
              </button>
            );
          })}

          {/* Goal roster — tracks progress across the Calibrate & Actionables phases */}
          {drafts.length > 0 && (
            <div className="mt-5 pt-5 border-t border-line">
              <div className="label mb-2">Goals · {drafts.length}</div>
              <div className="space-y-1">
                {drafts.map((d, i) => {
                  const isActive = i === activeGoalIdx;
                  return (
                    <div
                      key={d.id}
                      data-ui={`onboarding-roster-${d.id}`}
                      aria-current={isActive ? 'step' : undefined}
                      className={`flex items-center gap-2 text-[11px] px-2 py-1.5 border-l-2 transition ${
                        isActive ? 'border-glow bg-glow/[0.07] text-ink' : 'border-transparent'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isGoalOnboarded(d) ? 'bg-glow dot-glow' : 'bg-muted/50'}`} />
                      <span className={`truncate ${isActive ? 'text-ink font-medium' : isGoalOnboarded(d) ? 'text-ink2' : 'text-muted'}`}>{d.title}</span>
                      {isActive && <span className="ml-auto font-mono text-[8px] uppercase tracking-[0.15em] text-glow shrink-0">Editing</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        {/* ---- Main column: scrollable content + sticky footer ---- */}
        <main className="flex-1 flex flex-col min-h-0">
          {/* Compact phase strip (mobile) */}
          <div data-ui="onboarding-phasestrip" className="lg:hidden flex items-center gap-1.5 px-4 py-3 border-b border-line overflow-x-auto custom-scrollbar shrink-0">
            {PHASES.map((p, i) => {
              const state = i < activePhase ? 'done' : i === activePhase ? 'active' : 'todo';
              return (
                <React.Fragment key={p.key}>
                  {i > 0 && <span className={`h-px w-3 shrink-0 ${i <= activePhase ? 'bg-glow/50' : 'bg-line'}`} />}
                  <span
                    className={`shrink-0 font-mono text-[10px] uppercase tracking-wider px-2 py-1 border ${
                      state === 'active'
                        ? 'border-glow/50 text-glow bg-glow/10'
                        : state === 'done'
                        ? 'border-glow/30 text-ink2'
                        : 'border-line text-muted'
                    }`}
                  >
                    {p.label}
                  </span>
                </React.Fragment>
              );
            })}
            {activeGoalIdx !== null && drafts[activeGoalIdx] && (
              <span data-ui="onboarding-phasestrip-goal" className="shrink-0 flex items-center gap-1.5 ml-auto pl-2 font-mono text-[10px] uppercase tracking-wider text-glow">
                <Target className="w-3 h-3 shrink-0" />
                <span className="max-w-[9rem] truncate">{drafts[activeGoalIdx].title}</span>
                <span className="text-muted tabular-nums">{activeGoalIdx + 1}/{drafts.length}</span>
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar">
            <div className="max-w-3xl mx-auto p-4 sm:p-8 pb-8">

              {/* ================= STEP: WELCOME ================= */}
              {step.kind === 'welcome' && (
                <div data-ui="onboarding-step-welcome" className="animate-fade-in">
                  <div className="label text-glow mb-3 flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5" /> Welcome, player
                  </div>
                  <h2 className="font-display text-3xl sm:text-4xl font-semibold uppercase tracking-tight leading-[1.05]">
                    Turn a goal into a <span className="text-glow glow-text">system</span> that pays you XP.
                  </h2>
                  <p className="text-sm text-ink2 mt-4 leading-relaxed max-w-xl">
                    REFLECT doesn&rsquo;t just track habits — it maps the loop you actually run today, finds where it
                    breaks, and turns the fix into daily actions that reward you when you log proof. Here&rsquo;s the loop:
                  </p>

                  <div className="mt-8 grid sm:grid-cols-3 gap-3">
                    {[
                      { icon: Target, t: '1 · Goals', d: 'Name what you want to change. Pick a starter or type your own.' },
                      { icon: Workflow, t: '2 · System', d: 'What happens now, where it breaks, and the routine that should replace it.' },
                      { icon: ListChecks, t: '3 · Actions', d: 'Small repeatable steps that install the fix — each pays an XP bounty.' },
                    ].map((c) => {
                      const Icon = c.icon;
                      return (
                        <div key={c.t} className="hud p-4">
                          <div className="w-8 h-8 chamfer-sm border border-glow/50 flex items-center justify-center text-glow mb-3">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="font-mono text-[11px] text-glow uppercase tracking-[0.14em]">{c.t}</div>
                          <p className="text-[12px] text-ink2 mt-1.5 leading-relaxed">{c.d}</p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-8 flex items-center gap-2 text-[12px] text-muted">
                    <Zap className="w-3.5 h-3.5 text-gold" />
                    Takes about 2 minutes. Every field is optional — you can refine it all later from the dashboard.
                  </div>
                </div>
              )}

              {/* ================= STEP: GOALS ================= */}
              {step.kind === 'goals' && (
                <div data-ui="onboarding-step-goals" className="animate-fade-in">
                  <div className="label text-glow mb-3">Phase 02 · Goals</div>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold uppercase tracking-tight">
                    What are you trying to change?
                  </h2>
                  <p className="text-sm text-ink2 mt-3 leading-relaxed max-w-xl">
                    Tap a starter or type your own. Start with 1–3 — you can always add more.
                  </p>

                  {/* Starter chips */}
                  <div data-ui="onboarding-starter-chips" className="mt-6 flex flex-wrap gap-2">
                    {STARTER_GOALS.map((g) => {
                      const added = drafts.some((d) => d.title.trim().toLowerCase() === g.toLowerCase());
                      return (
                        <button
                          key={g}
                          data-ui={`onboarding-starter-${slugifyLocal(g)}`}
                          onClick={() => (added ? undefined : handleAddGoal(g))}
                          disabled={added}
                          className={`chamfer-sm font-mono text-[11px] uppercase tracking-wider px-3 py-1.5 border transition flex items-center gap-1.5 ${
                            added ? 'border-glow/40 text-glow bg-glow/10 cursor-default' : 'border-line text-ink2 hover:border-lineglow hover:text-glow'
                          }`}
                        >
                          {added ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />} {g}
                        </button>
                      );
                    })}
                  </div>

                  <div data-ui="onboarding-goal-list" className="mt-6 space-y-2">
                    {drafts.map((d, i) => (
                      <div key={d.id} data-ui={`onboarding-goal-${d.id}`} className="hud p-4 flex items-center gap-3">
                        <Target className="w-4 h-4 text-glow shrink-0" />
                        <input
                          data-ui={`onboarding-goal-title-${d.id}`}
                          value={d.title}
                          onChange={(e) => updateDraft(i, { title: e.target.value })}
                          className="input-sys flex-1 text-sm text-ink py-1.5 bg-transparent"
                        />
                        <span className={`font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 border shrink-0 ${isGoalOnboarded(d) ? 'text-glow border-glow/30 bg-glow/10' : 'text-muted border-line'}`}>
                          {isGoalOnboarded(d) ? 'Calibrated' : 'Needs setup'}
                        </span>
                        {d.isNew && (
                          <button data-ui={`onboarding-goal-remove-${d.id}`} onClick={() => handleRemoveGoal(i)} className="text-muted hover:text-hp p-1 transition" title="Remove">
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}

                    <div data-ui="onboarding-add-goal" className="hud p-4 flex items-center gap-3">
                      <Plus className="w-4 h-4 text-muted shrink-0" />
                      <div className="input-field flex-1">
                        <input
                          data-ui="onboarding-new-goal-input"
                          value={newGoalTitle}
                          onChange={(e) => setNewGoalTitle(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') handleAddGoal(); }}
                          placeholder="e.g. Sleep early"
                          className="input-sys w-full text-sm text-ink placeholder-muted/60 py-1.5"
                        />
                      </div>
                      <button data-ui="onboarding-add-goal-button" onClick={() => handleAddGoal()} disabled={!newGoalTitle.trim()} className="btn-sys chamfer-sm text-[11px] font-mono uppercase tracking-wider px-3 py-1.5 flex items-center gap-1.5">
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                    </div>
                  </div>

                  {drafts.length === 0 && (
                    <p className="text-[12px] text-muted mt-4">Add at least one goal to continue.</p>
                  )}
                </div>
              )}

              {/* ================= STEP: SYSTEM ================= */}
              {step.kind === 'system' && current && (
                <div data-ui="onboarding-step-system" className="animate-fade-in">
                  <div className="label text-glow mb-3 flex items-center gap-2">
                    <Workflow className="w-3.5 h-3.5" /> Phase 03 · Calibrate · System diagnosis
                  </div>
                  <GoalHeadline key={`sys-${current.id}`} title={current.title} />
                  <p className="text-sm text-ink2 mt-3 leading-relaxed max-w-xl">
                    Map the loop you&rsquo;re actually running today, name the flaw, then write the system that should replace it.
                    Not sure? <button data-ui="onboarding-system-example-toggle" onClick={() => setShowExample((v) => !v)} className="text-glow hover:underline inline-flex items-center gap-0.5">
                      {showExample ? 'Hide' : 'See'} a worked example <ChevronDown className={`w-3 h-3 transition ${showExample ? 'rotate-180' : ''}`} />
                    </button>
                  </p>

                  {showExample && (
                    <div data-ui="onboarding-system-example" className="hud p-4 mt-4 text-[12px] leading-relaxed space-y-2">
                      <div className="label text-glow">Example · &ldquo;Sleep early&rdquo;</div>
                      <p><span className="text-hp font-mono text-[10px] uppercase">Now </span><span className="text-ink2">11pm → pick up phone → Instagram → mind numb → &ldquo;I feel tired&rdquo; → sleep at 1am.</span></p>
                      <p><span className="text-warn font-mono text-[10px] uppercase">Flaw </span><span className="text-ink2">the phone is within reach at the exact moment willpower is lowest.</span></p>
                      <p><span className="text-glow font-mono text-[10px] uppercase">Fix </span><span className="text-ink2">phone on charger outside the room at 10:30 → read 20 min → lights out 11pm.</span></p>
                    </div>
                  )}

                  <div className="mt-6 space-y-5">
                    {([
                      {
                        key: 'current' as const,
                        label: 'Existing system / pattern',
                        hint: 'What actually happens, step by step.',
                        placeholder: 'e.g. 11pm → pick up phone → instagram → mind numb → "I feel tired" → sleep at 1am',
                        color: 'border-hp/50',
                      },
                      {
                        key: 'flaw' as const,
                        label: 'Flaw in the system',
                        hint: 'Where exactly does the loop break you?',
                        placeholder: 'e.g. the phone is within reach at the exact moment willpower is lowest',
                        color: 'border-warn/50',
                      },
                      {
                        key: 'fix' as const,
                        label: 'Correct / expected system',
                        hint: 'The routine that should run instead.',
                        placeholder: 'e.g. sleep routine: phone on charger outside room at 10:30 → read 20 min → lights out 11pm',
                        color: 'border-glow/50',
                      },
                    ]).map((f) => (
                      <div key={f.key} data-ui={`onboarding-system-${f.key}`} className={`hud p-4 border-l-2 ${f.color}`}>
                        <div className="flex items-baseline justify-between gap-2 mb-2">
                          <span className="label">{f.label}</span>
                          <span className="text-[10px] text-muted">{f.hint}</span>
                        </div>
                        <textarea
                          data-ui={`onboarding-system-${f.key}-input`}
                          value={current.system[f.key]}
                          onChange={(e) => updateDraft(step.idx, { system: { ...current.system, [f.key]: e.target.value } })}
                          placeholder={f.placeholder}
                          rows={2}
                          className="w-full bg-void/60 border border-line focus:border-glow/40 p-3 text-sm text-ink placeholder-muted/50 outline-none resize-none transition leading-relaxed"
                        />
                      </div>
                    ))}
                  </div>

                  {!current.system.current.trim() && !current.system.fix.trim() && (
                    <p className="text-[11px] text-muted mt-4 flex items-center gap-1.5">
                      <Zap className="w-3 h-3 text-gold" /> In a hurry? Skip this — the goal just shows as &ldquo;Needs setup&rdquo; and you can fill it in later.
                    </p>
                  )}
                </div>
              )}

              {/* ================= STEP: ACTIONABLES ================= */}
              {step.kind === 'actions' && current && (
                <div data-ui="onboarding-step-actions" className="animate-fade-in">
                  <div className="label text-glow mb-3 flex items-center gap-2">
                    <ListChecks className="w-3.5 h-3.5" /> Phase 04 · Actionables
                  </div>
                  <GoalHeadline key={`act-${current.id}`} title={current.title} />
                  <p className="text-sm text-ink2 mt-3 leading-relaxed max-w-xl">
                    Concrete steps that install the fix. Just name each one — it pays an XP bounty when you log proof.
                    Tap <span className="text-glow">Tune</span> to adjust how often, how hard, and what counts as done.
                  </p>

                  <div className="mt-6 space-y-6">
                    {current.tracks.map((track, ti) => (
                    <div key={track.id} data-ui={`onboarding-track-${track.id}`} className="space-y-3">
                      {/* Track header — hidden while the goal only has the auto-created default track */}
                      {!isDefaultOnlyTracks(current.tracks) && (
                        <div className="flex items-center gap-3 border-b border-line pb-2">
                          <span className="font-mono text-[10px] text-glow uppercase tracking-[0.15em] shrink-0">Track {ti + 1}</span>
                          <div className="input-field flex-1">
                            <input
                              data-ui={`onboarding-track-title-${track.id}`}
                              value={track.title}
                              onChange={(e) => updateTrackTitle(step.idx, track.id, e.target.value)}
                              placeholder="e.g. DSA, System design, Domain knowledge"
                              className="input-sys w-full text-sm text-ink placeholder-muted/50 py-1.5"
                            />
                          </div>
                          <span className="font-mono text-[9px] text-muted uppercase tracking-wider shrink-0 tabular-nums">
                            {track.actionables.filter((a) => a.title.trim()).length} item{track.actionables.filter((a) => a.title.trim()).length === 1 ? '' : 's'}
                          </span>
                          <button data-ui={`onboarding-track-remove-${track.id}`} onClick={() => removeTrack(step.idx, track.id)} className="text-muted hover:text-hp p-1 transition shrink-0" title="Remove track (and its actionables)">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {track.actionables.map((a, ai) => {
                        const isOpen = expandedActs.has(a.id);
                        return (
                        <div key={a.id} data-ui={`onboarding-actionable-${a.id}`} className="hud p-4">
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[10px] text-muted shrink-0">#{ai + 1}</span>
                            <div className="input-field flex-1">
                              <input
                                data-ui={`onboarding-actionable-title-${a.id}`}
                                value={a.title}
                                onChange={(e) => updateActionable(step.idx, track.id, a.id, { title: e.target.value })}
                                placeholder="e.g. Phone on charger outside the room by 10:30pm"
                                className="input-sys w-full text-sm text-ink placeholder-muted/50 py-1.5"
                              />
                            </div>
                            <span data-ui={`onboarding-actionable-bounty-${a.id}`} className="chamfer-sm flex items-center gap-1.5 font-mono text-[11px] text-gold border border-gold/40 bg-gold/[0.08] px-2.5 py-1 shrink-0 tabular-nums" title="Bounty per completion">
                              <Coins className="w-3 h-3" /> +{a.bounty} XP
                            </span>
                            <button data-ui={`onboarding-actionable-remove-${a.id}`} onClick={() => removeActionable(step.idx, track.id, a.id)} className="text-muted hover:text-hp p-1 transition shrink-0" title="Remove">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Summary + Tune toggle (progressive disclosure) */}
                          <div className="flex items-center justify-between gap-3 mt-3">
                            <div className="flex items-center gap-1.5 flex-wrap font-mono text-[9px] uppercase tracking-wider text-muted">
                              <span className="px-1.5 py-0.5 border border-line">{CADENCE_LABEL[a.cadence]}</span>
                              <span className="px-1.5 py-0.5 border border-line">{a.difficulty}</span>
                              <span className="px-1.5 py-0.5 border border-line tabular-nums">{a.estMinutes}m</span>
                              <span className="px-1.5 py-0.5 border border-line">{PROOF_LABEL[a.proofType]}</span>
                            </div>
                            <button
                              data-ui={`onboarding-actionable-tune-${a.id}`}
                              onClick={() => toggleExpanded(a.id)}
                              className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-ink2 hover:text-glow flex items-center gap-1 transition"
                            >
                              {isOpen ? 'Done' : 'Tune'} <ChevronDown className={`w-3.5 h-3.5 transition ${isOpen ? 'rotate-180' : ''}`} />
                            </button>
                          </div>

                          {isOpen && (
                          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4 pt-4 border-t border-line">
                            {/* Cadence */}
                            <div data-ui={`onboarding-actionable-cadence-${a.id}`}>
                              <div className="label mb-1.5">Repetition</div>
                              <div className="flex gap-1">
                                {CADENCES.map((c) => (
                                  <button key={c} onClick={() => updateActionable(step.idx, track.id, a.id, { cadence: c })} className={`flex-1 text-[10px] font-mono uppercase tracking-wider px-1 py-1.5 border transition ${a.cadence === c ? 'border-glow/50 text-glow bg-glow/10' : 'border-line text-muted hover:text-ink2'}`}>
                                    {CADENCE_LABEL[c]}
                                  </button>
                                ))}
                              </div>
                            </div>
                            {/* Difficulty */}
                            <div data-ui={`onboarding-actionable-difficulty-${a.id}`}>
                              <div className="label mb-1.5">Difficulty</div>
                              <div className="flex gap-1">
                                {DIFFICULTIES.map((df) => (
                                  <button key={df} onClick={() => updateActionable(step.idx, track.id, a.id, { difficulty: df })} className={`flex-1 text-[10px] font-mono uppercase tracking-wider px-1 py-1.5 border transition ${a.difficulty === df ? 'border-glow/50 text-glow bg-glow/10' : 'border-line text-muted hover:text-ink2'}`}>
                                    {df}
                                  </button>
                                ))}
                              </div>
                            </div>
                            {/* Time */}
                            <div data-ui={`onboarding-actionable-time-${a.id}`}>
                              <div className="label mb-1.5">Time taken (min)</div>
                              <input
                                type="number"
                                min={0}
                                step={5}
                                value={a.estMinutes}
                                onChange={(e) => updateActionable(step.idx, track.id, a.id, { estMinutes: Math.max(0, Number(e.target.value) || 0) })}
                                className="w-full bg-void/60 border border-line focus:border-glow/40 px-2.5 py-1.5 text-sm text-ink outline-none transition tabular-nums"
                              />
                            </div>
                            {/* Proof */}
                            <div data-ui={`onboarding-actionable-proof-${a.id}`}>
                              <div className="label mb-1.5">Proof of done</div>
                              <div className="flex gap-1">
                                {PROOFS.map((p) => (
                                  <button key={p} onClick={() => updateActionable(step.idx, track.id, a.id, { proofType: p })} title={PROOF_HINT[p]} className={`flex-1 text-[10px] font-mono uppercase tracking-wider px-1 py-1.5 border transition ${a.proofType === p ? 'border-mp/50 text-mp bg-mp/10' : 'border-line text-muted hover:text-ink2'}`}>
                                    {PROOF_LABEL[p]}
                                  </button>
                                ))}
                              </div>
                              <p className="text-[11px] text-muted mt-2">{PROOF_HINT[a.proofType]}</p>
                            </div>
                          </div>
                          )}
                        </div>
                        );
                      })}

                      <button data-ui={`onboarding-add-actionable-${track.id}`} onClick={() => addActionable(step.idx, track.id)} className="w-full border border-dashed border-line hover:border-lineglow text-ink2 hover:text-glow font-mono text-[11px] uppercase tracking-wider py-3 flex items-center justify-center gap-2 transition">
                        <Plus className="w-4 h-4" /> Add action item{!isDefaultOnlyTracks(current.tracks) && track.title.trim() ? ` · ${track.title.trim()}` : ''}
                      </button>
                    </div>
                    ))}

                    <button data-ui="onboarding-add-track" onClick={() => addTrack(step.idx)} className="w-full border border-dashed border-glow/30 hover:border-glow/60 text-glow/70 hover:text-glow font-mono text-[11px] uppercase tracking-wider py-3 flex items-center justify-center gap-2 transition">
                      <Plus className="w-4 h-4" /> Add track — split this goal into sub-areas
                    </button>
                  </div>
                </div>
              )}

              {/* ================= STEP: CHECKPOINT ================= */}
              {step.kind === 'checkpoint' && (() => {
                const done = drafts[step.idx];
                const nextIdx = step.idx + 1 < drafts.length ? step.idx + 1 : null;
                const doneActionables = draftActionables(done).filter((a) => a.title.trim());
                const actCount = doneActionables.length;
                const bountySum = doneActionables.reduce((s, a) => s + a.bounty, 0);
                const trackCount = done.tracks.length;
                return (
                  <div data-ui="onboarding-step-checkpoint" className="animate-fade-in">
                    <div className="label text-glow mb-3 flex items-center gap-2">
                      <ClipboardCheck className="w-3.5 h-3.5" /> Checkpoint
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold uppercase tracking-tight">
                      <span className="text-glow glow-text">&ldquo;{done.title}&rdquo;</span> calibrated.
                    </h2>
                    <p className="text-sm text-ink2 mt-3 leading-relaxed max-w-xl">
                      System diagnosed · {trackCount > 1 ? `${trackCount} tracks · ` : ''}{actCount} actionable{actCount === 1 ? '' : 's'} worth{' '}
                      <span className="text-gold font-mono">+{bountySum} XP</span> in bounties.
                      Set up another goal now, or continue — you can always add more later.
                    </p>

                    <div className="mt-8 space-y-3">
                      {/* Next pending goal from the original list */}
                      {nextIdx !== null && (
                        <button
                          data-ui="onboarding-checkpoint-next-goal"
                          onClick={() => setStep({ kind: 'system', idx: nextIdx })}
                          className="hud w-full p-4 flex items-center gap-3 text-left hover:border-lineglow transition group"
                        >
                          <Target className="w-4 h-4 text-glow shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-ink font-medium truncate">Calibrate next goal: {drafts[nextIdx].title}</p>
                            <p className="text-[11px] text-muted mt-0.5">{drafts.length - 1 - step.idx} goal(s) still pending</p>
                          </div>
                          <ArrowRight className="w-4 h-4 text-muted group-hover:text-glow transition shrink-0" />
                        </button>
                      )}

                      {/* Add a brand-new goal */}
                      <div data-ui="onboarding-checkpoint-add" className="hud p-4 flex items-center gap-3">
                        <Plus className="w-4 h-4 text-muted shrink-0" />
                        <div className="input-field flex-1">
                          <input
                            data-ui="onboarding-checkpoint-add-input"
                            value={newGoalTitle}
                            onChange={(e) => setNewGoalTitle(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') handleAddGoalAndCalibrate(); }}
                            placeholder="Add another goal… e.g. Morning deep work"
                            className="input-sys w-full text-sm text-ink placeholder-muted/60 py-1.5"
                          />
                        </div>
                        <button
                          data-ui="onboarding-checkpoint-add-button"
                          onClick={handleAddGoalAndCalibrate}
                          disabled={!newGoalTitle.trim()}
                          className="btn-sys chamfer-sm text-[11px] font-mono uppercase tracking-wider px-3 py-1.5 flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add &amp; calibrate
                        </button>
                      </div>

                      {/* Escape hatch — finish now without calibrating remaining goals */}
                      {nextIdx !== null && (
                        <button
                          data-ui="onboarding-checkpoint-skip-review"
                          onClick={() => setStep({ kind: 'review' })}
                          className="w-full text-center font-mono text-[10px] uppercase tracking-wider text-muted hover:text-glow py-2 transition"
                        >
                          Skip remaining · go straight to review
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* ================= STEP: REVIEW ================= */}
              {step.kind === 'review' && (
                <div data-ui="onboarding-step-review" className="animate-fade-in">
                  <div className="label text-glow mb-3 flex items-center gap-2">
                    <ClipboardCheck className="w-3.5 h-3.5" /> Final phase · Review
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold uppercase tracking-tight">
                    Calibration summary
                  </h2>

                  <div className="mt-8 space-y-4">
                    {drafts.map((d, i) => (
                      <div key={d.id} data-ui={`onboarding-review-${d.id}`} className="hud p-5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Target className="w-4 h-4 text-glow shrink-0" />
                            <span className="font-display text-base font-semibold uppercase tracking-wide truncate">{d.title}</span>
                          </div>
                          <button data-ui={`onboarding-review-edit-${d.id}`} onClick={() => { setSingleGoalMode(true); setStep({ kind: 'system', idx: i }); }} className="text-[10px] font-mono uppercase tracking-wider text-glow hover:text-ink flex items-center gap-1 shrink-0">
                            Edit <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="grid sm:grid-cols-3 gap-3 mt-4">
                          {[
                            { k: 'Current', v: d.system.current, c: 'border-hp/50 text-hp' },
                            { k: 'Flaw', v: d.system.flaw, c: 'border-warn/50 text-warn' },
                            { k: 'Expected', v: d.system.fix, c: 'border-glow/50 text-glow' },
                          ].map((s) => (
                            <div key={s.k} className={`border-l-2 ${s.c.split(' ')[0]} bg-panel/40 p-3`}>
                              <div className={`label text-[9px] ${s.c.split(' ')[1]}`}>{s.k}</div>
                              <p className="text-[12px] text-ink2 mt-1.5 leading-relaxed whitespace-pre-wrap">{s.v || '—'}</p>
                            </div>
                          ))}
                        </div>

                        {draftActionables(d).filter((a) => a.title.trim()).length > 0 ? (
                          <div className="mt-4 space-y-3">
                            {d.tracks.filter((t) => t.actionables.some((a) => a.title.trim())).map((t) => (
                              <div key={t.id} data-ui={`onboarding-review-track-${t.id}`}>
                                {!isDefaultOnlyTracks(d.tracks) && (
                                  <div className="flex items-center gap-2 mb-1.5">
                                    <span className="font-mono text-[9px] text-glow uppercase tracking-[0.15em]">{t.title.trim() || DEFAULT_TRACK_TITLE}</span>
                                    <span className="flex-1 h-px bg-line" />
                                  </div>
                                )}
                                <div className="space-y-1.5">
                                  {t.actionables.filter((a) => a.title.trim()).map((a) => (
                                    <div key={a.id} className="flex items-center gap-2.5 text-xs text-ink2 border border-line px-3 py-2">
                                      <span className="w-1.5 h-1.5 rounded-full bg-glow dot-glow shrink-0" />
                                      <span className="flex-1 truncate text-ink">{a.title}</span>
                                      <span className="font-mono text-[9px] text-muted uppercase shrink-0">{CADENCE_LABEL[a.cadence]} · {a.difficulty} · {PROOF_LABEL[a.proofType]}</span>
                                      <span className="font-mono text-[10px] text-gold shrink-0 tabular-nums">+{a.bounty}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-muted mt-4">No actionables yet — you can add them later from the dashboard.</p>
                        )}
                      </div>
                    ))}
                  </div>

                  {saveError && (
                    <p data-ui="onboarding-save-error" className="text-xs text-hp mt-4">{saveError}</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ---- Sticky nav footer ---- */}
          <footer data-ui="onboarding-nav" className="shrink-0 border-t border-line bg-void2/80 backdrop-blur-md">
            <div className="max-w-3xl mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-3">
              {nav?.back ? (
                <button data-ui="onboarding-nav-back" onClick={goBack} className="chamfer flex items-center gap-2 border border-line hover:border-lineglow text-ink2 hover:text-ink font-mono text-xs uppercase tracking-[0.16em] px-5 py-3 transition">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
              ) : (
                <span />
              )}
              <button
                data-ui="onboarding-nav-next"
                onClick={nav?.primary.onClick}
                disabled={nav?.primary.disabled}
                className={`${nav?.primary.gold ? 'btn-gold' : 'btn-sys'} chamfer led flex items-center gap-2 font-mono text-xs uppercase tracking-[0.16em] px-7 py-3`}
              >
                {step.kind === 'review'
                  ? (isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />)
                  : null}
                {nav?.primary.label}
                {step.kind !== 'review' && <ArrowRight className="w-4 h-4" />}
              </button>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={null}>
      <OnboardingInner />
    </Suspense>
  );
}
