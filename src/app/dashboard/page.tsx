'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  BookText,
  Target,
  LogOut,
  RefreshCw,
  Workflow,
  ChevronRight,
  Settings2,
  Coins,
  CheckCircle2,
  Circle,
  Radar,
  ArrowRight,
  ListChecks,
  PenLine,
  Plus,
  X,
} from 'lucide-react';
import { JournalStore, Goal } from '@/lib/journal';
import { getMockUser, clearMockUser, MockUser } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { LevelInfo, computeLevel, rankForLevel } from '@/lib/gamification';
import {
  Actionable,
  GoalSystem,
  isClaimableOn,
  isGoalOnboarded,
  rewardKeyFor,
  CADENCE_LABEL,
  normalizeTracks,
  allActionables,
  isDefaultOnlyTracks,
} from '@/lib/actionables';
import { RankBadge } from '@/components/RankBadge';
import { StatusWindow } from '@/components/StatusWindow';
import { LevelUpOverlay } from '@/components/LevelUpOverlay';
import { XpToastStack, XpToastItem } from '@/components/XpToastStack';
import { UserChip } from '@/components/UserChip';

/* ------------------------------------------------------------------
   Dashboard — the command deck between login and the journal.
   Shows each goal's system diagnosis (current → flaw → expected)
   and its actionables with XP bounties. Completing an actionable
   logs proof (per its proof type) and pays the bounty into the
   Hunter system.
------------------------------------------------------------------ */

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
}

export default function DashboardPage() {
  const router = useRouter();

  const [user, setUser] = useState<MockUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [store, setStore] = useState<JournalStore | null>(null);

  // Hunter System state
  const [levelInfo, setLevelInfo] = useState<LevelInfo>(() => computeLevel(0));
  const [showStatus, setShowStatus] = useState(false);
  const [levelUpQueue, setLevelUpQueue] = useState<{ level: number; rankChanged: boolean }[]>([]);
  const [xpToasts, setXpToasts] = useState<XpToastItem[]>([]);
  const toastIdRef = useRef(0);
  const [patternsCount, setPatternsCount] = useState(0);

  // Proof-note modal state
  const [proofTarget, setProofTarget] = useState<{ goal: Goal; actionable: Actionable } | null>(null);
  const [proofText, setProofText] = useState('');

  // System-calibration modal state (add/edit a goal's diagnosis in place — no onboarding redirect).
  const [calibrateTarget, setCalibrateTarget] = useState<Goal | null>(null);
  const [calibrateForm, setCalibrateForm] = useState<GoalSystem>({ current: '', flaw: '', fix: '' });

  const today = todayISO();

  useEffect(() => {
    const mockUser = getMockUser();
    if (!mockUser) {
      router.replace('/login');
      return;
    }
    setUser(mockUser);

    async function load() {
      try {
        const res = await apiFetch('/api/journal');
        const data = await res.json();
        if (data.success) {
          const s: JournalStore = data.store;
          // Only force onboarding for a genuinely fresh user with no goals.
          // Goals that exist but aren't fully calibrated are surfaced in the
          // "Uncalibrated" banner below — sending them back to onboarding would
          // loop forever, since the wizard lets the system diagnosis be skipped.
          if (s.goals.length === 0) {
            router.replace('/onboarding');
            return;
          }
          setStore(s);
        }
        const resGami = await apiFetch('/api/gamification');
        const dataGami = await resGami.json();
        if (dataGami.success) setLevelInfo(dataGami.level);
        const resPat = await apiFetch('/api/patterns');
        const dataPat = await resPat.json();
        if (dataPat.success) setPatternsCount(dataPat.store.patterns.length);
      } catch (err) {
        console.error('Failed to load dashboard data', err);
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, [router]);

  const handleLogout = () => {
    clearMockUser();
    router.replace('/login');
  };

  const claimReward = async (rewardKey: string, xp: number, label: string) => {
    try {
      const res = await apiFetch('/api/gamification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rewardKey, xp }),
      });
      const data = await res.json();
      if (!data.success || !data.applied) return;
      const previousLevel = levelInfo.level;
      setLevelInfo(data.level);
      const toastId = toastIdRef.current++;
      setXpToasts((prev) => [...prev, { id: toastId, label, xp }]);
      setTimeout(() => setXpToasts((prev) => prev.filter((t) => t.id !== toastId)), 2600);
      if (data.leveledUp) {
        const rankChanged = rankForLevel(data.level.level).label !== rankForLevel(data.previousLevel ?? previousLevel).label;
        setLevelUpQueue((prev) => [...prev, { level: data.level.level, rankChanged }]);
      }
    } catch (err) {
      console.error('Failed to claim reward', err);
    }
  };

  const persistStore = async (updated: JournalStore) => {
    setStore(updated);
    try {
      await apiFetch('/api/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store: updated, createBackupFlag: false }),
      });
    } catch (err) {
      console.error('Failed to save', err);
    }
  };

  const hasEntryToday = (goal: Goal): boolean =>
    goal.sections.some((s) => s.entries.some((e) => e.date === today && e.content.trim()));

  // ---- Completing an actionable ----
  const completeActionable = (goal: Goal, actionable: Actionable, proof?: string) => {
    if (!store || !isClaimableOn(actionable, today)) return;
    const updated: JournalStore = {
      ...store,
      goals: store.goals.map((g) => {
        if (g.id !== goal.id) return g;
        return {
          ...g,
          actionables: undefined,
          tracks: normalizeTracks(g).map((t) => ({
            ...t,
            actionables: t.actionables.map((a) =>
              a.id === actionable.id
                ? { ...a, completions: [...a.completions, { date: today, proof, xp: a.bounty }] }
                : a
            ),
          })),
        };
      }),
    };
    persistStore(updated);
    claimReward(rewardKeyFor(goal.id, actionable, today), actionable.bounty, `Bounty · ${actionable.title.slice(0, 32)}`);
  };

  const handleCompleteClick = (goal: Goal, actionable: Actionable) => {
    if (actionable.proofType === 'note') {
      setProofTarget({ goal, actionable });
      setProofText('');
      return;
    }
    if (actionable.proofType === 'journal') {
      if (!hasEntryToday(goal)) {
        router.push('/app');
        return;
      }
      completeActionable(goal, actionable, `journal entry · ${today}`);
      return;
    }
    completeActionable(goal, actionable); // check
  };

  const submitProof = () => {
    if (!proofTarget || !proofText.trim()) return;
    completeActionable(proofTarget.goal, proofTarget.actionable, proofText.trim());
    setProofTarget(null);
    setProofText('');
  };

  // ---- Calibration (system diagnosis) ----
  const openCalibrate = (goal: Goal) => {
    setCalibrateForm(goal.system ?? { current: '', flaw: '', fix: '' });
    setCalibrateTarget(goal);
  };

  const submitCalibration = () => {
    if (!store || !calibrateTarget) return;
    const system: GoalSystem = {
      current: calibrateForm.current.trim(),
      flaw: calibrateForm.flaw.trim(),
      fix: calibrateForm.fix.trim(),
    };
    persistStore({
      ...store,
      goals: store.goals.map((g) => (g.id === calibrateTarget.id ? { ...g, system } : g)),
    });
    setCalibrateTarget(null);
  };

  // Close either modal on Escape (keyboard affordance for both dialogs).
  useEffect(() => {
    if (!calibrateTarget && !proofTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCalibrateTarget(null);
        setProofTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [calibrateTarget, proofTarget]);

  // ---- Derived stats ----
  const stats = useMemo(() => {
    let totalWords = 0;
    let totalEntries = 0;
    const entryDates = new Set<string>();
    let bountiesEarned = 0;
    let openBounties = 0;
    store?.goals.forEach((g) => {
      g.sections.forEach((s) => s.entries.forEach((e) => {
        if (e.content.trim()) { entryDates.add(e.date); totalEntries++; totalWords += wordCount(e.content); }
      }));
      allActionables(g).forEach(({ actionable: a }) => {
        a.completions.forEach((c) => { bountiesEarned += c.xp; });
        if (isClaimableOn(a, today)) openBounties += a.bounty;
      });
    });
    let streak = 0;
    let offset = 0;
    while (offset < 366) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (entryDates.has(ds)) { streak++; offset++; }
      else if (offset === 0) { offset++; }
      else break;
    }
    return { totalWords, totalEntries, streak, bountiesEarned, openBounties };
  }, [store, today]);

  if (isLoading || !store) {
    return (
      <div data-ui="dashboard-loading" className="flex flex-col items-center justify-center bg-void text-muted gap-4 h-screen">
        <RefreshCw className="w-8 h-8 animate-spin text-glow" />
        <p className="font-mono text-xs uppercase tracking-[0.25em]">Loading command deck…</p>
      </div>
    );
  }

  return (
    <div data-ui="dashboard-screen" className="min-h-screen bg-void text-ink flex flex-col">
      {/* Top bar */}
      <header data-ui="dashboard-topbar" className="h-16 flex items-center justify-between px-4 sm:px-6 border-b border-line bg-void2/70 backdrop-blur-md shrink-0 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="chamfer-sm w-8 h-8 border border-glow/70 flex items-center justify-center text-glow led">
            <BookText className="w-4 h-4" />
          </div>
          <div>
            <h1 className="font-display text-lg font-semibold tracking-[0.08em] uppercase leading-none">
              <span className="text-glow glow-text">RE</span>FLECT
            </h1>
            <p className="label mt-1">System · Command Deck</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link data-ui="dashboard-open-journal" href="/app" className="btn-sys chamfer-sm hidden sm:flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider px-4 py-2">
            <PenLine className="w-3.5 h-3.5" /> Open Journal <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <RankBadge levelInfo={levelInfo} onClick={() => setShowStatus(true)} />
          <div className="flex items-center gap-2 pl-3 border-l border-line">
            {user && <UserChip user={user} />}
            <button data-ui="dashboard-logout" onClick={handleLogout} title="Log out" className="text-ink2 border border-line hover:border-hp/40 hover:text-hp px-2.5 py-1.5 transition">
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto custom-scrollbar">
        <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8">

          {/* Stats strip */}
          <div data-ui="dashboard-stats" className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3">
            {[
              { k: 'Streak', v: `${stats.streak}d` },
              { k: 'Entries', v: stats.totalEntries },
              { k: 'Words', v: stats.totalWords.toLocaleString() },
              { k: 'XP Earned', v: stats.bountiesEarned, gold: true },
              { k: 'Open Bounties', v: `+${stats.openBounties}`, gold: true },
            ].map((s) => (
              <div key={s.k} data-ui={`dashboard-stat-${s.k.toLowerCase().replace(/\s+/g, '-')}`} className="hud p-3.5">
                <div className="label">{s.k}</div>
                <div className={`font-mono text-xl font-bold mt-1.5 tabular-nums ${s.gold ? 'text-gold' : 'text-ink'}`}>{s.v}</div>
              </div>
            ))}
          </div>

          {/* Quick nav (mobile journal button + patterns) */}
          <div className="flex sm:hidden gap-2 mt-3">
            <Link href="/app" className="btn-sys chamfer-sm flex-1 flex items-center justify-center gap-2 text-[11px] font-mono uppercase tracking-wider py-2.5">
              <PenLine className="w-3.5 h-3.5" /> Open Journal
            </Link>
          </div>

          {/* Goal cards — every goal renders, calibrated or not */}
          <div className="mt-6 space-y-5">
            {store.goals.map((goal) => {
              const tracks = normalizeTracks(goal);
              const actionables = tracks.flatMap((t) => t.actionables);
              const claimable = actionables.filter((a) => isClaimableOn(a, today));
              const showTrackHeaders = !isDefaultOnlyTracks(tracks);
              const calibrated = isGoalOnboarded(goal);
              return (
                <div key={goal.id} data-ui={`dashboard-goal-${goal.id}`} className="hud card-frame-in p-5 sm:p-6">
                  {/* Goal header */}
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="chamfer-sm w-8 h-8 border border-glow/50 text-glow flex items-center justify-center shrink-0">
                        <Target className="w-4 h-4" />
                      </span>
                      <h2 className="font-display text-lg sm:text-xl font-semibold uppercase tracking-wide truncate">{goal.title}</h2>
                      {!calibrated && (
                        <span data-ui={`dashboard-goal-uncalibrated-${goal.id}`} className="font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 border border-warn/40 text-warn bg-warn/[0.08] shrink-0">
                          Uncalibrated
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[10px] text-muted uppercase tracking-wider">
                        {claimable.length} open · {actionables.length} total
                      </span>
                      <Link data-ui={`dashboard-goal-edit-${goal.id}`} href={`/onboarding?goal=${goal.id}`} title="Edit system & actionables" className="text-muted hover:text-glow border border-line hover:border-lineglow p-1.5 transition">
                        <Settings2 className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>

                  {/* System diagnosis — shown when calibrated, otherwise a blank add-in-place prompt */}
                  {calibrated ? (
                    <div data-ui={`dashboard-system-${goal.id}`} className="mt-5">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="label flex items-center gap-1.5"><Workflow className="w-3 h-3" /> System diagnosis</div>
                        <button
                          data-ui={`dashboard-calibrate-edit-${goal.id}`}
                          onClick={() => openCalibrate(goal)}
                          className="text-[10px] font-mono uppercase tracking-wider text-muted hover:text-glow flex items-center gap-1 transition focus:outline-none focus-visible:ring-1 focus-visible:ring-glow/50"
                        >
                          <Settings2 className="w-3 h-3" /> Edit
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-3 gap-3">
                        {[
                          { k: 'Current system', v: goal.system!.current, border: 'border-hp/50', label: 'text-hp' },
                          { k: 'Flaw', v: goal.system!.flaw, border: 'border-warn/50', label: 'text-warn' },
                          { k: 'Expected system', v: goal.system!.fix, border: 'border-glow/50', label: 'text-glow' },
                        ].map((s, i) => (
                          <div key={s.k} className={`relative border-l-2 ${s.border} bg-panel/40 p-3.5`}>
                            <div className={`label text-[9px] ${s.label} flex items-center gap-1.5`}>
                              <Workflow className="w-3 h-3" /> {s.k}
                            </div>
                            <p className="text-[12px] text-ink2 mt-2 leading-relaxed whitespace-pre-wrap">{s.v || '—'}</p>
                            {i < 2 && (
                              <ChevronRight className="hidden sm:block absolute top-1/2 -right-2.5 -translate-y-1/2 w-4 h-4 text-muted z-10" />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <button
                      data-ui={`dashboard-calibrate-cta-${goal.id}`}
                      onClick={() => openCalibrate(goal)}
                      className="mt-5 w-full border border-dashed border-warn/40 hover:border-glow/60 bg-warn/[0.04] hover:bg-glow/[0.04] p-4 flex items-center gap-3 text-left transition group focus:outline-none focus-visible:ring-1 focus-visible:ring-glow/50"
                    >
                      <span className="chamfer-sm w-9 h-9 border border-warn/50 text-warn group-hover:border-glow/60 group-hover:text-glow flex items-center justify-center shrink-0 transition">
                        <Workflow className="w-4 h-4" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-ink font-medium">
                          Add system diagnosis <span className="text-muted font-normal">· optional</span>
                        </p>
                        <p className="text-[11px] text-muted mt-0.5">Map what happens now, the flaw, and the fix — or leave it blank and add it anytime.</p>
                      </div>
                      <span className="chamfer-sm text-[10px] font-mono uppercase tracking-wider text-glow border border-glow/40 bg-glow/10 px-3 py-1.5 flex items-center gap-1.5 shrink-0">
                        <Plus className="w-3.5 h-3.5" /> Calibrate
                      </span>
                    </button>
                  )}

                  {/* Actionables */}
                  <div className="mt-5">
                    <div className="label mb-2 flex items-center gap-1.5">
                      <ListChecks className="w-3 h-3" /> Actionables
                    </div>
                    {actionables.length === 0 && (
                      <p className="text-xs text-muted">
                        No actionables — <Link href={`/onboarding?goal=${goal.id}`} className="text-glow hover:underline">add some</Link>.
                      </p>
                    )}
                    <div className="space-y-3">
                      {tracks.map((track) => {
                        const trackOpen = track.actionables.filter((a) => isClaimableOn(a, today)).length;
                        return (
                      <div key={track.id} data-ui={`dashboard-track-${goal.id}-${track.id}`}>
                        {showTrackHeaders && (
                          <div className="flex items-center gap-2 mb-1.5">
                            <span className="font-mono text-[10px] text-glow uppercase tracking-[0.15em]">{track.title}</span>
                            <span className="flex-1 h-px bg-line" />
                            <span className="font-mono text-[9px] text-muted uppercase tracking-wider tabular-nums">
                              {trackOpen} open · {track.actionables.length} total
                            </span>
                          </div>
                        )}
                        <div className="space-y-1.5">
                      {track.actionables.map((a) => {
                        const open = isClaimableOn(a, today);
                        const doneToday = a.completions.some((c) => c.date === today);
                        const lastProof = a.completions[a.completions.length - 1]?.proof;
                        return (
                          <div key={a.id} data-ui={`dashboard-actionable-${a.id}`} className={`flex items-center gap-3 border px-3 py-2.5 transition ${open ? 'border-line hover:border-lineglow' : 'border-line/60 bg-panel/30'}`}>
                            {open ? <Circle className="w-4 h-4 text-muted shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-glow shrink-0" />}
                            <div className="flex-1 min-w-0">
                              <p className={`text-sm truncate ${open ? 'text-ink' : 'text-ink2 line-through decoration-glow/40'}`}>{a.title}</p>
                              <p className="font-mono text-[9px] text-muted uppercase tracking-wider mt-0.5">
                                {CADENCE_LABEL[a.cadence]} · {a.difficulty} · {a.estMinutes}min · {a.completions.length}× done
                                {!open && lastProof ? <span className="normal-case tracking-normal"> · proof: {lastProof.slice(0, 48)}</span> : null}
                              </p>
                            </div>
                            <span className="chamfer-sm flex items-center gap-1 font-mono text-[10px] text-gold border border-gold/40 bg-gold/[0.08] px-2 py-0.5 shrink-0 tabular-nums">
                              <Coins className="w-3 h-3" /> +{a.bounty}
                            </span>
                            {open ? (
                              <button
                                data-ui={`dashboard-actionable-complete-${a.id}`}
                                onClick={() => handleCompleteClick(goal, a)}
                                className="btn-gold chamfer-sm text-[10px] font-mono uppercase tracking-wider px-3 py-1.5 shrink-0"
                                title={a.proofType === 'journal' && !hasEntryToday(goal) ? 'Requires today\'s journal entry — opens the journal' : 'Complete and claim bounty'}
                              >
                                {a.proofType === 'journal' && !hasEntryToday(goal) ? 'Write proof' : 'Claim'}
                              </button>
                            ) : (
                              <span className="font-mono text-[9px] text-muted uppercase tracking-wider shrink-0">{doneToday ? 'Done today' : a.cadence === 'one-off' ? 'Done' : 'Cooling'}</span>
                            )}
                          </div>
                        );
                      })}
                        </div>
                      </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Footer links */}
                  <div className="mt-4 pt-3 border-t border-line flex items-center gap-4">
                    <Link href="/app" className="text-[10px] font-mono uppercase tracking-wider text-glow hover:text-ink flex items-center gap-1.5">
                      <PenLine className="w-3 h-3" /> Journal this goal
                    </Link>
                    <span className="font-mono text-[9px] text-muted uppercase tracking-wider ml-auto">
                      {hasEntryToday(goal) ? '● Logged today' : '○ No entry today'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Patterns teaser */}
          <div data-ui="dashboard-patterns-teaser" className="hud mt-6 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="chamfer-sm w-8 h-8 border border-mp/50 text-mp flex items-center justify-center shrink-0">
                <Radar className="w-4 h-4" />
              </span>
              <div>
                <p className="text-sm text-ink font-medium">Pattern tracker</p>
                <p className="text-[11px] text-muted">{patternsCount} pattern{patternsCount === 1 ? '' : 's'} logged — catch the loops as they happen.</p>
              </div>
            </div>
            <Link href="/app" className="text-[10px] font-mono uppercase tracking-wider text-mp hover:text-ink flex items-center gap-1 shrink-0">
              Open <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </main>

      {/* Proof-note modal */}
      {proofTarget && (
        <div data-ui="dashboard-proof-modal" className="fixed inset-0 z-50 flex items-center justify-center bg-void/80 backdrop-blur-sm p-4" onClick={() => setProofTarget(null)}>
          <div className="hud card-frame-in w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <div className="label text-gold mb-2 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5" /> Claim bounty · +{proofTarget.actionable.bounty} XP
            </div>
            <h3 className="font-display text-lg font-semibold uppercase tracking-wide">{proofTarget.actionable.title}</h3>
            <p className="text-xs text-ink2 mt-2">Log your proof of completion — one line is enough.</p>
            <div className="input-field mt-4">
              <textarea
                data-ui="dashboard-proof-input"
                value={proofText}
                onChange={(e) => setProofText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submitProof(); }}
                placeholder="e.g. lights off at 10:45pm, phone on the kitchen charger"
                rows={2}
                autoFocus
                className="w-full bg-void/60 border border-line focus:border-gold/40 p-3 text-sm text-ink placeholder-muted/50 outline-none resize-none transition leading-relaxed"
              />
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button data-ui="dashboard-proof-cancel" onClick={() => setProofTarget(null)} className="chamfer-sm border border-line hover:border-lineglow text-ink2 hover:text-ink font-mono text-[11px] uppercase tracking-wider px-4 py-2 transition">
                Cancel
              </button>
              <button data-ui="dashboard-proof-submit" onClick={submitProof} disabled={!proofText.trim()} className="btn-gold chamfer-sm font-mono text-[11px] uppercase tracking-wider px-5 py-2">
                Submit proof · claim
              </button>
            </div>
          </div>
        </div>
      )}

      {/* System-calibration modal */}
      {calibrateTarget && (
        <div
          data-ui="dashboard-calibrate-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="calibrate-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-void/80 backdrop-blur-sm p-4"
          onClick={() => setCalibrateTarget(null)}
        >
          <div className="hud card-frame-in w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto custom-scrollbar" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="label text-glow mb-1 flex items-center gap-1.5">
                  <Workflow className="w-3.5 h-3.5" /> System calibration
                </div>
                <h3 id="calibrate-title" className="font-display text-lg font-semibold uppercase tracking-wide">{calibrateTarget.title}</h3>
              </div>
              <button data-ui="dashboard-calibrate-close" onClick={() => setCalibrateTarget(null)} title="Close" className="text-muted hover:text-ink p-1 -mr-1 -mt-1 transition focus:outline-none focus-visible:ring-1 focus-visible:ring-glow/50">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-ink2 mt-2">Optional — map the loop you run now, the flaw, and the fix. Skip any field and add it later; nothing here is required.</p>

            <div className="mt-5 space-y-4">
              {([
                { key: 'current', label: 'Existing system / pattern', hint: 'What actually happens, step by step.', placeholder: 'e.g. 11pm → phone → instagram → tired → sleep at 1am', color: 'border-hp/50' },
                { key: 'flaw', label: 'Flaw in the system', hint: 'Where does the loop break you?', placeholder: 'e.g. the phone is within reach when willpower is lowest', color: 'border-warn/50' },
                { key: 'fix', label: 'Correct / expected system', hint: 'The routine that should run instead.', placeholder: 'e.g. phone on charger outside room 10:30 → read → lights out 11pm', color: 'border-glow/50' },
              ] as const).map((f) => (
                <div key={f.key} className={`border-l-2 ${f.color} pl-3`}>
                  <div className="flex items-baseline justify-between gap-2 mb-1.5">
                    <label htmlFor={`calibrate-${f.key}`} className="label">{f.label}</label>
                    <span className="text-[10px] text-muted">{f.hint}</span>
                  </div>
                  <textarea
                    id={`calibrate-${f.key}`}
                    data-ui={`dashboard-calibrate-${f.key}`}
                    value={calibrateForm[f.key]}
                    onChange={(e) => setCalibrateForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    placeholder={f.placeholder}
                    rows={2}
                    className="w-full bg-void/60 border border-line focus:border-glow/40 focus:ring-1 focus:ring-glow/30 p-3 text-sm text-ink placeholder-muted/50 outline-none resize-none transition leading-relaxed"
                  />
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center justify-between gap-2">
              <p className="text-[10px] text-muted font-mono uppercase tracking-wider">Esc to dismiss</p>
              <div className="flex items-center gap-2">
                <button data-ui="dashboard-calibrate-cancel" onClick={() => setCalibrateTarget(null)} className="chamfer-sm border border-line hover:border-lineglow text-ink2 hover:text-ink font-mono text-[11px] uppercase tracking-wider px-4 py-2 transition focus:outline-none focus-visible:ring-1 focus-visible:ring-glow/50">
                  Cancel
                </button>
                <button data-ui="dashboard-calibrate-save" onClick={submitCalibration} className="btn-sys chamfer-sm font-mono text-[11px] uppercase tracking-wider px-5 py-2 flex items-center gap-1.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-glow/50">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Save calibration
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hunter System overlays */}
      {showStatus && (
        <StatusWindow
          levelInfo={levelInfo}
          streak={stats.streak}
          totalWords={stats.totalWords}
          totalEntries={stats.totalEntries}
          patternsTracked={patternsCount}
          onClose={() => setShowStatus(false)}
        />
      )}
      {levelUpQueue.length > 0 && (
        <LevelUpOverlay
          level={levelUpQueue[0].level}
          rankChanged={levelUpQueue[0].rankChanged}
          onDone={() => setLevelUpQueue((q) => q.slice(1))}
        />
      )}
      <XpToastStack toasts={xpToasts} />
    </div>
  );
}
