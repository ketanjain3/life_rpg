'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Save,
  Search,
  Clock,
  History,
  AlertCircle,
  ChevronRight,
  ChevronLeft,
  Plus,
  RefreshCw,
  Edit3,
  X,
  FileText,
  FolderOpen,
  Target,
  Layers,
  LogOut,
  BookText,
  Radar,
  Maximize2,
  Minimize2,
  Trash2,
  CornerDownLeft,
  LayoutDashboard,
  Menu,
} from 'lucide-react';
import { JournalStore, Goal, JournalSection, JournalEntry } from '@/lib/journal';
import { normalizeTracks, isDefaultOnlyTracks, type Track } from '@/lib/actionables';
import { Pattern, PatternStore } from '@/lib/patterns';
import { getMockUser, clearMockUser, MockUser } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { LevelInfo, computeLevel, rankForLevel } from '@/lib/gamification';
import { RankBadge } from '@/components/RankBadge';
import { StatusWindow } from '@/components/StatusWindow';
import { LevelUpOverlay } from '@/components/LevelUpOverlay';
import { useToast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { DailyQuests, QuestItem } from '@/components/DailyQuests';
import { UserChip } from '@/components/UserChip';

const SUGGESTED_TAGS = [
  'Avoidance',
  'Sunk cost',
  'Attribution',
  'All-or-nothing',
  'Confirmation',
  'Catastrophizing',
  'Late night',
  'Work',
  'People',
];

const RECURRING_THRESHOLD = 3;

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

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

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
}

function countStoreWords(store: JournalStore | null): number {
  if (!store) return 0;
  let total = 0;
  store.goals.forEach((g) => g.sections.forEach((s) => s.entries.forEach((e) => {
    total += wordCount(e.content);
  })));
  return total;
}

// Flatten every non-empty entry across all goals/sections into one chronological
// text blob — the Summary panel's contents.
function buildJournalSummary(store: JournalStore | null): string {
  if (!store) return '';
  interface Row { date: string; goal: string; section: string; content: string }
  const rows: Row[] = [];
  store.goals.forEach((g) =>
    g.sections.forEach((s) =>
      s.entries.forEach((e) => {
        if (e.content.trim()) {
          rows.push({ date: e.date, goal: g.title, section: displaySectionTitle(g, s), content: e.content.trim() });
        }
      })
    )
  );
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return rows
    .map((r) => `${hudStamp(r.date)} · ${r.goal} / ${r.section}\n\n${r.content}`)
    .join('\n\n' + '─'.repeat(32) + '\n\n');
}

function formatDateLabel(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

// A track's journal section stores the track name as its title, which repeats the
// track header everywhere it's shown. When journaling, the useful label is the
// actionable(s) the track is about — so surface those instead, falling back to
// the section (track) title when a track has no actionables yet.
function displaySectionTitle(goal: Goal, section: JournalSection): string {
  if (!section.id.startsWith('track-')) return section.title;
  const track = normalizeTracks(goal).find((t) => `track-${t.id}` === section.id);
  const titles = track?.actionables.map((a) => a.title.trim()).filter(Boolean) ?? [];
  return titles.length > 0 ? titles.join(' · ') : section.title;
}

// 2026.07.06 · MON
function hudStamp(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  const dow = d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  return `${dateStr.replace(/-/g, '.')} · ${dow}`;
}

function upsertEntry(store: JournalStore, goalId: string, sectionId: string, date: string, content: string): JournalStore {
  return {
    goals: store.goals.map((g) => {
      if (g.id !== goalId) return g;
      return {
        ...g,
        sections: g.sections.map((s) => {
          if (s.id !== sectionId) return s;
          const entries = [...s.entries];
          const idx = entries.findIndex((e) => e.date === date);
          const newEntry: JournalEntry = { date, content, updatedAt: new Date().toISOString() };
          if (idx >= 0) entries[idx] = newEntry;
          else entries.push(newEntry);
          entries.sort((a, b) => b.date.localeCompare(a.date));
          return { ...s, entries };
        }),
      };
    }),
  };
}

interface SearchResult {
  goalId: string;
  goalTitle: string;
  sectionId: string;
  sectionTitle: string;
  snippet: string;
}

type Surface = 'journal' | 'patterns';

export default function Dashboard() {
  const router = useRouter();

  // Auth (mock)
  const [user, setUser] = useState<MockUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const mockUser = getMockUser();
    if (!mockUser) {
      router.replace('/login');
      return;
    }
    setUser(mockUser);
    setAuthChecked(true);
  }, [router]);

  const handleLogout = () => {
    clearMockUser();
    router.replace('/login');
  };

  // Shell state
  const [surface, setSurface] = useState<Surface>('journal');
  const [focusMode, setFocusMode] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // ESC exits focus mode
  useEffect(() => {
    if (!focusMode) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocusMode(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusMode]);

  // Journal state
  const [store, setStore] = useState<JournalStore | null>(null);
  const [backups, setBackups] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [activeGoalId, setActiveGoalId] = useState<string>('');
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const [expandedGoals, setExpandedGoals] = useState<Record<string, boolean>>({});
  const [expandedTracks, setExpandedTracks] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [backupStatus, setBackupStatus] = useState<string>('');
  const [showBackups, setShowBackups] = useState(false);
  const [journalDate, setJournalDate] = useState<string>(() => todayISO());
  const [rightPanelMode, setRightPanelMode] = useState<'history' | 'summary'>('history');
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Patterns state
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [patternSave, setPatternSave] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [newPatternText, setNewPatternText] = useState('');
  const [newPatternTags, setNewPatternTags] = useState<string[]>([]);
  const [tagFilter, setTagFilter] = useState<string | null>(null);

  // Hunter System (gamification) state
  const [levelInfo, setLevelInfo] = useState<LevelInfo>(() => computeLevel(0));
  const [showStatus, setShowStatus] = useState(false);
  const [levelUpQueue, setLevelUpQueue] = useState<{ level: number; rankChanged: boolean }[]>([]);
  const { pushXp } = useToast();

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

      pushXp(label, xp);

      if (data.leveledUp) {
        const rankChanged = rankForLevel(data.level.level).label !== rankForLevel(data.previousLevel ?? previousLevel).label;
        setLevelUpQueue((prev) => [...prev, { level: data.level.level, rankChanged }]);
      }
    } catch (err) {
      console.error('Failed to claim reward', err);
    }
  };

  // Load initial data
  useEffect(() => {
    if (!authChecked) return;
    async function loadData() {
      try {
        setIsLoading(true);
        const resJournal = await apiFetch('/api/journal');
        const dataJournal = await resJournal.json();
        if (dataJournal.success) {
          setStore(dataJournal.store);
          setBackups(dataJournal.backups);
          setExpandedGoals(Object.fromEntries(dataJournal.store.goals.map((g: Goal) => [g.id, true])));
          const firstGoal = dataJournal.store.goals[0];
          if (firstGoal) {
            setActiveGoalId(firstGoal.id);
            if (firstGoal.sections[0]) setActiveSectionId(firstGoal.sections[0].id);
          }
        }

        const resPatterns = await apiFetch('/api/patterns');
        const dataPatterns = await resPatterns.json();
        if (dataPatterns.success) setPatterns(dataPatterns.store.patterns);

        const resGami = await apiFetch('/api/gamification');
        const dataGami = await resGami.json();
        if (dataGami.success) setLevelInfo(dataGami.level);
      } catch (err) {
        console.error('Failed to load data', err);
        setSaveStatus('error');
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, [authChecked]);

  // ---- Journal persistence ----
  const persistStore = async (updatedStore: JournalStore, autoBackup = true) => {
    setSaveStatus('saving');
    try {
      const res = await apiFetch('/api/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store: updatedStore, createBackupFlag: autoBackup }),
      });
      const data = await res.json();
      if (data.success) {
        setSaveStatus('saved');
        setBackups(data.backups);
        if (data.backupName && !autoBackup) {
          setBackupStatus(`Manual restore point created`);
          setTimeout(() => setBackupStatus(''), 5000);
        }
        setTimeout(() => setSaveStatus('idle'), 2000);
      } else {
        setSaveStatus('error');
      }
    } catch (err) {
      console.error('Error saving journal', err);
      setSaveStatus('error');
    }
  };

  const handleEntryChange = (goalId: string, sectionId: string, date: string, newText: string) => {
    if (!store) return;
    const updated = upsertEntry(store, goalId, sectionId, date, newText);
    setStore(updated);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    setSaveStatus('saving');
    saveTimeoutRef.current = setTimeout(() => {
      persistStore(updated, true);
      if (newText.trim() && date === todayISO()) {
        claimReward(`daily-write-${date}`, 20, "Today's Entry Logged");
      }
    }, 1200);
  };

  const triggerManualSave = () => {
    if (!store) return;
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    persistStore(store, false);
  };

  const handleManualBackup = async () => {
    if (!store) return;
    setSaveStatus('saving');
    try {
      const res = await apiFetch('/api/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store, createBackupFlag: true }),
      });
      const data = await res.json();
      if (data.success) {
        setSaveStatus('saved');
        setBackups(data.backups);
        setBackupStatus('Restore point created');
        setTimeout(() => { setBackupStatus(''); setSaveStatus('idle'); }, 4000);
      } else {
        setSaveStatus('error');
      }
    } catch (err) {
      console.error(err);
      setSaveStatus('error');
    }
  };

  const handleRevertBackup = async (backupFile: string) => {
    if (!confirm(`Load data from restore point "${backupFile}"? This overwrites your current unsaved edits.`)) return;
    setIsLoading(true);
    try {
      if (store) {
        await apiFetch('/api/journal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ store, createBackupFlag: true }),
        });
      }
      const restoreRes = await apiFetch('/api/journal/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backupFile }),
      });
      const data = await restoreRes.json();
      if (data.success) {
        setStore(data.store);
        setExpandedGoals(Object.fromEntries(data.store.goals.map((g: Goal) => [g.id, true])));
        const firstGoal = data.store.goals[0];
        setActiveGoalId(firstGoal?.id ?? '');
        setActiveSectionId(firstGoal?.sections?.[0]?.id ?? '');
        setBackupStatus('Restored from restore point');
        setShowBackups(false);
        setTimeout(() => setBackupStatus(''), 5000);
      } else {
        alert('Failed to restore: ' + data.error);
      }
    } catch (err) {
      alert('Error restoring: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsLoading(false);
    }
  };

  // ---- Goal / Section CRUD ----
  const handleAddGoal = () => {
    if (!store) return;
    const title = window.prompt('New goal name:');
    if (!title || !title.trim()) return;
    const existingIds = new Set(store.goals.map((g) => g.id));
    const id = uniqueIdLocal(slugifyLocal(title.trim()), existingIds);
    const newGoal: Goal = { id, title: title.trim(), sections: [] };
    const updated: JournalStore = { goals: [...store.goals, newGoal] };
    setStore(updated);
    setExpandedGoals((prev) => ({ ...prev, [id]: true }));
    persistStore(updated, true);
  };

  const handleRenameGoal = (goalId: string) => {
    if (!store) return;
    const goal = store.goals.find((g) => g.id === goalId);
    if (!goal) return;
    const title = window.prompt('Rename goal:', goal.title);
    if (!title || !title.trim() || title.trim() === goal.title) return;
    const updated: JournalStore = { goals: store.goals.map((g) => (g.id === goalId ? { ...g, title: title.trim() } : g)) };
    setStore(updated);
    persistStore(updated, true);
  };

  const handleDeleteGoal = (goalId: string) => {
    if (!store) return;
    const goal = store.goals.find((g) => g.id === goalId);
    if (!goal) return;
    if (!confirm(`Delete goal "${goal.title}" and all ${goal.sections.length} section(s)? A restore point is kept.`)) return;
    const updated: JournalStore = { goals: store.goals.filter((g) => g.id !== goalId) };
    setStore(updated);
    if (activeGoalId === goalId) { setActiveGoalId(''); setActiveSectionId(''); }
    persistStore(updated, true);
  };

  const handleAddSection = (goalId: string) => {
    if (!store) return;
    const goal = store.goals.find((g) => g.id === goalId);
    if (!goal) return;
    const title = window.prompt('New section name:');
    if (!title || !title.trim()) return;
    const existingIds = new Set(goal.sections.map((s) => s.id));
    const id = uniqueIdLocal(slugifyLocal(title.trim()), existingIds);
    const newSection: JournalSection = { id, title: title.trim(), entries: [] };
    const updated: JournalStore = {
      goals: store.goals.map((g) => (g.id === goalId ? { ...g, sections: [...g.sections, newSection] } : g)),
    };
    setStore(updated);
    setActiveGoalId(goalId);
    setActiveSectionId(id);
    setExpandedGoals((prev) => ({ ...prev, [goalId]: true }));
    persistStore(updated, true);
  };

  const handleRenameSection = (goalId: string, sectionId: string) => {
    if (!store) return;
    const goal = store.goals.find((g) => g.id === goalId);
    const section = goal?.sections.find((s) => s.id === sectionId);
    if (!goal || !section) return;

    // Track sections display the track's actionable title(s), not `section.title`
    // (see displaySectionTitle). When such a section maps to a single actionable,
    // rename that actionable so the edit affects what's actually shown.
    const track = normalizeTracks(goal).find((t) => `track-${t.id}` === sectionId);
    const soleActionable = track && track.actionables.length === 1 ? track.actionables[0] : null;
    if (track && soleActionable) {
      const title = window.prompt('Rename action item:', soleActionable.title);
      if (!title || !title.trim() || title.trim() === soleActionable.title) return;
      const renameActionable = (t: Track): Track =>
        t.id !== track.id ? t : { ...t, actionables: t.actionables.map((a) => (a.id === soleActionable.id ? { ...a, title: title.trim() } : a)) };
      const updated: JournalStore = {
        goals: store.goals.map((g) => {
          if (g.id !== goalId) return g;
          // Update whichever storage the track lives in (modern `tracks` or legacy flat `actionables`).
          if (g.tracks && g.tracks.length > 0) return { ...g, tracks: g.tracks.map(renameActionable) };
          if (g.actionables && g.actionables.length > 0) {
            return { ...g, actionables: g.actionables.map((a) => (a.id === soleActionable.id ? { ...a, title: title.trim() } : a)) };
          }
          return g;
        }),
      };
      setStore(updated);
      persistStore(updated, true);
      return;
    }

    const title = window.prompt('Rename section:', section.title);
    if (!title || !title.trim() || title.trim() === section.title) return;
    const updated: JournalStore = {
      goals: store.goals.map((g) =>
        g.id !== goalId ? g : { ...g, sections: g.sections.map((s) => (s.id === sectionId ? { ...s, title: title.trim() } : s)) }
      ),
    };
    setStore(updated);
    persistStore(updated, true);
  };

  const handleDeleteSection = (goalId: string, sectionId: string) => {
    if (!store) return;
    const goal = store.goals.find((g) => g.id === goalId);
    const section = goal?.sections.find((s) => s.id === sectionId);
    if (!goal || !section) return;
    if (!confirm(`Delete section "${section.title}" and its ${section.entries.length} entr(ies)? A restore point is kept.`)) return;
    const updated: JournalStore = {
      goals: store.goals.map((g) => (g.id !== goalId ? g : { ...g, sections: g.sections.filter((s) => s.id !== sectionId) })),
    };
    setStore(updated);
    if (activeGoalId === goalId && activeSectionId === sectionId) setActiveSectionId('');
    persistStore(updated, true);
  };

  const handleSelectSection = (goalId: string, sectionId: string) => {
    setActiveGoalId(goalId);
    setActiveSectionId(sectionId);
    setSurface('journal');
    setMobileNavOpen(false);
  };

  const shiftJournalDay = (delta: number) => {
    const d = new Date(journalDate + 'T00:00:00');
    d.setDate(d.getDate() + delta);
    setJournalDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  };

  // ---- Patterns persistence ----
  const persistPatterns = async (updated: Pattern[]) => {
    setPatterns(updated);
    setPatternSave('saving');
    try {
      const res = await apiFetch('/api/patterns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store: { patterns: updated } as PatternStore }),
      });
      const data = await res.json();
      setPatternSave(data.success ? 'saved' : 'error');
      if (data.success) setTimeout(() => setPatternSave('idle'), 2000);
    } catch (err) {
      console.error('Failed to save patterns', err);
      setPatternSave('error');
    }
  };

  const toggleNewTag = (tag: string) => {
    setNewPatternTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleLogPattern = () => {
    const text = newPatternText.trim();
    if (!text) return;
    const today = todayISO();
    const nowIso = new Date().toISOString();
    // Auto-group: if the same text already exists, add an occurrence instead of duplicating.
    const existingIdx = patterns.findIndex((p) => p.text.trim().toLowerCase() === text.toLowerCase());
    let updated: Pattern[];
    if (existingIdx >= 0) {
      const existingId = patterns[existingIdx].id;
      updated = patterns.map((p, i) =>
        i === existingIdx
          ? { ...p, occurrences: [...p.occurrences, today], tags: Array.from(new Set([...p.tags, ...newPatternTags])), updatedAt: nowIso }
          : p
      );
      claimReward(`pattern-notice-${existingId}-${today}`, 4, 'Pattern Noticed Again');
    } else {
      const existingIds = new Set(patterns.map((p) => p.id));
      const id = uniqueIdLocal(slugifyLocal(text.slice(0, 40)), existingIds);
      const newPattern: Pattern = { id, text, tags: newPatternTags, occurrences: [today], createdAt: nowIso, updatedAt: nowIso };
      updated = [newPattern, ...patterns];
      claimReward(`pattern-new-${id}`, 8, 'New Pattern Logged');
    }
    setNewPatternText('');
    setNewPatternTags([]);
    persistPatterns(updated);
  };

  const handleNoticedAgain = (id: string) => {
    const today = todayISO();
    const nowIso = new Date().toISOString();
    persistPatterns(patterns.map((p) => (p.id === id ? { ...p, occurrences: [...p.occurrences, today], updatedAt: nowIso } : p)));
    claimReward(`pattern-notice-${id}-${today}`, 4, 'Pattern Noticed Again');
  };

  const handleDeletePattern = (id: string) => {
    const p = patterns.find((x) => x.id === id);
    if (!p) return;
    if (!confirm(`Delete this pattern and its ${p.occurrences.length} log(s)?`)) return;
    persistPatterns(patterns.filter((x) => x.id !== id));
  };

  // ---- Derived ----
  const stats = useMemo(() => {
    const totalGoals = store?.goals.length ?? 0;
    const totalWords = countStoreWords(store);
    const entryDates = new Set<string>();
    let totalEntries = 0;
    store?.goals.forEach((g) => g.sections.forEach((s) => s.entries.forEach((e) => {
      if (e.content.trim()) { entryDates.add(e.date); totalEntries++; }
    })));

    // Journaling streak: consecutive days (allowing today to be empty) with an entry.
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
    return { totalGoals, totalWords, totalEntries, streak };
  }, [store]);

  // Streak-day bonus: each new streak length ever reached pays out once.
  useEffect(() => {
    if (stats.streak > 0) {
      claimReward(`streak-day-${stats.streak}`, 5 + Math.min(20, stats.streak), `${stats.streak}-Day Streak`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats.streak]);

  const dailyQuests: QuestItem[] = useMemo(() => {
    const todayDate = todayISO();
    const questDoneWrite = !!store?.goals.some((g) =>
      g.sections.some((s) => s.entries.some((e) => e.date === todayDate && e.content.trim()))
    );
    const questDonePattern = patterns.some((p) => p.occurrences.includes(todayDate));
    return [
      { id: 'write', label: "Log today's entry", done: questDoneWrite, xp: 20 },
      { id: 'pattern', label: 'Notice or log a pattern', done: questDonePattern, xp: 8 },
    ];
  }, [store, patterns]);

  const activeGoal = store?.goals.find((g) => g.id === activeGoalId);
  const activeSection = activeGoal?.sections.find((s) => s.id === activeSectionId);
  // When the open section belongs to a track, surface that track in the breadcrumb.
  const activeTrack = activeGoal && activeSectionId.startsWith('track-')
    ? normalizeTracks(activeGoal).find((t) => `track-${t.id}` === activeSectionId) ?? null
    : null;
  const activeEntry = activeSection?.entries.find((e) => e.date === journalDate);
  const entryContent = activeEntry?.content ?? '';
  const sortedEntries = activeSection ? [...activeSection.entries].sort((a, b) => b.date.localeCompare(a.date)) : [];
  const journalSummary = useMemo(() => buildJournalSummary(store), [store]);

  const searchResults: SearchResult[] = useMemo(() => {
    if (!store || !searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    const results: SearchResult[] = [];
    store.goals.forEach((g) => {
      g.sections.forEach((s) => {
        const titleMatch = s.title.toLowerCase().includes(q) || g.title.toLowerCase().includes(q);
        const matchingEntry = s.entries.find((e) => e.content.toLowerCase().includes(q));
        if (titleMatch || matchingEntry) {
          results.push({
            goalId: g.id, goalTitle: g.title, sectionId: s.id, sectionTitle: displaySectionTitle(g, s),
            snippet: matchingEntry ? matchingEntry.content.replace(/\s+/g, ' ').trim().slice(0, 140) : '',
          });
        }
      });
    });
    return results;
  }, [store, searchQuery]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    patterns.forEach((p) => p.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [patterns]);

  const sortedPatterns = useMemo(() => {
    const filtered = tagFilter ? patterns.filter((p) => p.tags.includes(tagFilter)) : patterns;
    return [...filtered].sort((a, b) => {
      if (b.occurrences.length !== a.occurrences.length) return b.occurrences.length - a.occurrences.length;
      const la = a.occurrences[a.occurrences.length - 1] ?? '';
      const lb = b.occurrences[b.occurrences.length - 1] ?? '';
      return lb.localeCompare(la);
    });
  }, [patterns, tagFilter]);

  const recurring = sortedPatterns.filter((p) => p.occurrences.length >= RECURRING_THRESHOLD);
  const occasional = sortedPatterns.filter((p) => p.occurrences.length < RECURRING_THRESHOLD);

  if (!authChecked || isLoading) {
    return (
      <div data-ui="app-loading-screen" className="flex flex-col items-center justify-center bg-void text-muted gap-4 h-screen">
        <RefreshCw className="w-8 h-8 animate-spin text-glow" />
        <p className="font-mono text-xs uppercase tracking-[0.25em]">
          {!authChecked ? 'Verifying session…' : 'Initializing system…'}
        </p>
      </div>
    );
  }

  const today = todayISO();

  // A single section row in the journal tree — reused for goal-level sections
  // (e.g. Daily Log) and for the log section nested under each track.
  const renderSectionRow = (goal: Goal, sec: JournalSection) => {
    const isActive = goal.id === activeGoalId && sec.id === activeSectionId;
    const hasToday = sec.entries.some((e) => e.date === today && e.content.trim());
    return (
      <button key={sec.id} data-ui={`journal-section-${sec.id}`} onClick={() => handleSelectSection(goal.id, sec.id)} className={`group/sec w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 transition border ${isActive ? 'bg-glow/[0.06] border-lineglow text-ink' : 'border-transparent hover:bg-panel/50 text-ink2 hover:text-ink'}`}>
        <span className="flex items-center gap-1.5 min-w-0">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${hasToday ? 'bg-glow dot-glow' : 'bg-line'}`} title={hasToday ? 'Logged today' : 'No entry today'} />
          <span className="text-xs font-medium truncate">{displaySectionTitle(goal, sec)}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          <span className="font-mono text-[9px] text-muted">{sec.entries.length}</span>
          <Edit3 data-ui={`journal-section-rename-${sec.id}`} onClick={(e) => { e.stopPropagation(); handleRenameSection(goal.id, sec.id); }} className="w-3 h-3 text-muted hover:text-ink opacity-0 group-hover/sec:opacity-100 transition" />
          <X data-ui={`journal-section-delete-${sec.id}`} onClick={(e) => { e.stopPropagation(); handleDeleteSection(goal.id, sec.id); }} className="w-3 h-3 text-muted hover:text-hp opacity-0 group-hover/sec:opacity-100 transition" />
        </span>
      </button>
    );
  };

  const saveIndicator = (status: typeof saveStatus, savedLabel: string) => {
    if (status === 'saving') return (
      <span className="font-mono text-[11px] tracking-wider text-warn flex items-center gap-1.5"><RefreshCw className="w-3 h-3 animate-spin" /> SAVING</span>
    );
    if (status === 'saved') return (
      <span className="font-mono text-[11px] tracking-wider text-glow flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-glow dot-glow" /> {savedLabel}</span>
    );
    if (status === 'error') return (
      <span className="font-mono text-[11px] tracking-wider text-hp flex items-center gap-1.5"><AlertCircle className="w-3 h-3" /> RETRY</span>
    );
    return null;
  };

  return (
    <div data-ui="app-shell" className="flex flex-col h-screen overflow-hidden text-ink bg-void">

      {/* Top app bar */}
      {!focusMode && (
        <header data-ui="app-topbar" className="h-16 flex items-center justify-between px-4 sm:px-6 border-b border-line bg-void2/70 backdrop-blur-md z-30 shrink-0">
          <div data-ui="app-topbar-brand" className="flex items-center gap-3">
            <button data-ui="app-topbar-menu" onClick={() => setMobileNavOpen(true)} title="Menu" className="md:hidden text-ink2 hover:text-ink border border-line hover:border-lineglow p-2 transition">
              <Menu className="w-4 h-4" />
            </button>
            <div data-ui="app-topbar-logo" className="chamfer-sm w-8 h-8 border border-glow/70 flex items-center justify-center text-glow led">
              <BookText className="w-4 h-4" />
            </div>
            <div>
              <h1 data-ui="app-topbar-title" className="font-display text-lg font-semibold tracking-[0.08em] uppercase leading-none">
                <span className="text-glow glow-text">RE</span>FLECT
              </h1>
              <p className="label mt-1">System · {surface === 'journal' ? 'Log' : 'Patterns'}</p>
            </div>
          </div>

          <div data-ui="app-topbar-actions" className="flex items-center gap-3">
            {backupStatus && (
              <span data-ui="app-topbar-backup-status" className="hidden sm:flex text-[11px] text-glow bg-glow/10 border border-glow/20 px-3 py-1 items-center gap-1.5 font-mono tracking-wider animate-fade-in">
                {backupStatus}
              </span>
            )}

            {surface === 'journal' && (
              <div data-ui="journal-save-controls" className="flex items-center gap-2">
                {saveIndicator(saveStatus, 'SAVED')}
                <button data-ui="journal-save-button" onClick={triggerManualSave} className="hidden sm:flex text-[11px] font-mono tracking-wider uppercase border border-line hover:border-lineglow text-ink2 hover:text-ink px-3 py-1.5 items-center gap-2 transition">
                  <Save className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Save</span>
                </button>
                <button data-ui="journal-restore-toggle" onClick={() => setShowBackups(!showBackups)} className={`hidden sm:flex text-[11px] font-mono tracking-wider uppercase border px-3 py-1.5 items-center gap-2 transition ${showBackups ? 'bg-glow/10 border-glow/40 text-glow' : 'border-line hover:border-lineglow text-ink2'}`}>
                  <History className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Restore</span>
                </button>
              </div>
            )}

            <Link data-ui="app-topbar-dashboard" href="/dashboard" title="Command deck" className="hidden sm:flex text-[11px] font-mono tracking-wider uppercase border border-line hover:border-lineglow text-ink2 hover:text-ink px-3 py-1.5 items-center gap-2 transition">
              <LayoutDashboard className="w-3.5 h-3.5" /> <span className="hidden lg:inline">Deck</span>
            </Link>

            <RankBadge levelInfo={levelInfo} onClick={() => setShowStatus(true)} />

            <div data-ui="app-topbar-user" className="flex items-center gap-2 pl-3 border-l border-line">
              {user && <UserChip user={user} />}
              <button data-ui="app-topbar-logout" onClick={handleLogout} title="Log out" className="text-ink2 border border-line hover:border-hp/40 hover:text-hp px-2.5 py-1.5 transition">
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main frame */}
      <div className="flex-1 flex overflow-hidden">

        {/* Left rail (desktop) / slide-in drawer (mobile) */}
        {!focusMode && (
          <>
            {mobileNavOpen && (
              <div data-ui="app-sidebar-backdrop" onClick={() => setMobileNavOpen(false)} className="fixed inset-0 bg-black/60 z-40 md:hidden" />
            )}
            <aside data-ui="app-sidebar" className={`${mobileNavOpen ? 'flex' : 'hidden'} md:flex fixed md:static inset-y-0 left-0 z-50 md:z-auto w-72 border-r border-line bg-void2 md:bg-void2/40 flex-col shrink-0`}>
            {/* Surface switch */}
            <nav data-ui="sidebar-surface-nav" className="p-3 flex flex-col gap-1 border-b border-line">
              <button data-ui="sidebar-nav-journal" onClick={() => setSurface('journal')} className={`flex items-center gap-3 px-3 py-2.5 font-mono text-xs tracking-[0.12em] uppercase transition border ${surface === 'journal' ? 'text-glow border-lineglow bg-glow/[0.06]' : 'text-ink2 border-transparent hover:text-ink'}`}>
                <BookText className="w-4 h-4" /> Journal
              </button>
              <button data-ui="sidebar-nav-patterns" onClick={() => setSurface('patterns')} className={`flex items-center justify-between px-3 py-2.5 font-mono text-xs tracking-[0.12em] uppercase transition border ${surface === 'patterns' ? 'text-glow border-lineglow bg-glow/[0.06]' : 'text-ink2 border-transparent hover:text-ink'}`}>
                <span className="flex items-center gap-3"><Radar className="w-4 h-4" /> Patterns</span>
                {patterns.length > 0 && <span className="text-[10px] text-muted">{patterns.length}</span>}
              </button>
              {surface === 'journal' && (
                <button data-ui="sidebar-nav-restore" onClick={() => { setShowBackups(true); setMobileNavOpen(false); }} className="sm:hidden flex items-center gap-3 px-3 py-2.5 font-mono text-xs tracking-[0.12em] uppercase transition border border-transparent text-ink2 hover:text-ink">
                  <History className="w-4 h-4" /> Restore
                </button>
              )}
              <Link data-ui="sidebar-nav-dashboard" href="/dashboard" className="sm:hidden flex items-center gap-3 px-3 py-2.5 font-mono text-xs tracking-[0.12em] uppercase transition border border-transparent text-ink2 hover:text-ink">
                <LayoutDashboard className="w-4 h-4" /> Command Deck
              </Link>
            </nav>

            {surface === 'journal' ? (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* Stats */}
                <div data-ui="journal-stats" className="grid grid-cols-3 gap-2 p-3 border-b border-line">
                  {[
                    { k: 'Words', v: stats.totalWords.toLocaleString() },
                    { k: 'Entries', v: stats.totalEntries },
                    { k: 'Streak', v: `${stats.streak}d` },
                  ].map((s) => (
                    <div key={s.k} data-ui={`journal-stat-${s.k.toLowerCase()}`} className="border border-line p-2.5 bg-panel/50">
                      <div className="label">{s.k}</div>
                      <div className="font-mono text-base font-bold mt-1 text-ink tabular-nums">{s.v}</div>
                    </div>
                  ))}
                </div>

                <DailyQuests quests={dailyQuests} />

                {/* Search */}
                <div data-ui="journal-search" className="p-3 border-b border-line">
                  <div className="input-field relative">
                    <Search className="absolute left-1 top-2.5 w-4 h-4 text-muted" />
                    <input
                      data-ui="journal-search-input"
                      type="text"
                      placeholder="Search entries…"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="input-sys w-full py-2 pl-7 pr-8 text-xs text-ink placeholder-muted transition"
                    />
                    {searchQuery && (
                      <button data-ui="journal-search-clear" onClick={() => setSearchQuery('')} className="absolute right-3 top-2.5 text-muted hover:text-ink">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Tree or search results */}
                <div data-ui="journal-tree-scroll" className="flex-1 overflow-y-auto custom-scrollbar">
                  {!searchQuery.trim() ? (
                    <div data-ui="journal-tree" className="p-2 space-y-1">
                      <div data-ui="journal-tree-header" className="px-2 py-1.5 flex items-center justify-between">
                        <span className="label">Goals · Sections</span>
                        <button data-ui="journal-add-goal-button" onClick={handleAddGoal} className="text-[10px] font-mono uppercase tracking-wider text-glow hover:text-ink flex items-center gap-1 px-1.5 py-0.5 hover:bg-glow/10 transition">
                          <Plus className="w-3 h-3" /> Goal
                        </button>
                      </div>

                      {store?.goals.map((goal) => {
                        const expanded = expandedGoals[goal.id] !== false;
                        const tracks = normalizeTracks(goal);
                        const showTracks = !isDefaultOnlyTracks(tracks);
                        const trackSectionIds = showTracks
                          ? new Set(tracks.map((t) => `track-${t.id}`))
                          : new Set<string>();
                        // Sections not owned by a track (Daily Log, ad-hoc sections) sit at goal level.
                        const goalLevelSections = goal.sections.filter((s) => !trackSectionIds.has(s.id));
                        return (
                          <div key={goal.id} data-ui={`journal-goal-${goal.id}`} className="space-y-0.5">
                            <div className="group flex items-center gap-1.5 px-2 py-1.5 hover:bg-panel/60 transition">
                              <button data-ui={`journal-goal-toggle-${goal.id}`} onClick={() => setExpandedGoals((p) => ({ ...p, [goal.id]: !expanded }))} className="text-muted hover:text-ink shrink-0">
                                <ChevronRight className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-90' : ''}`} />
                              </button>
                              <Target className="w-3.5 h-3.5 text-glow/70 shrink-0" />
                              <span className="flex-1 text-xs font-semibold text-ink truncate">{goal.title}</span>
                              <span className="font-mono text-[9px] text-muted shrink-0">{showTracks ? `${tracks.length}t` : goal.sections.length}</span>
                              <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                                <button data-ui={`journal-goal-rename-${goal.id}`} onClick={() => handleRenameGoal(goal.id)} title="Rename" className="text-muted hover:text-ink p-0.5"><Edit3 className="w-3 h-3" /></button>
                                <button data-ui={`journal-goal-delete-${goal.id}`} onClick={() => handleDeleteGoal(goal.id)} title="Delete" className="text-muted hover:text-hp p-0.5"><X className="w-3 h-3" /></button>
                              </div>
                            </div>

                            {expanded && (
                              <div className="ml-4 pl-3 border-l border-line space-y-0.5">
                                {/* Goal-level sections (Daily Log, etc.) */}
                                {goalLevelSections.map((sec) => renderSectionRow(goal, sec))}

                                {/* Tracks → each track's log section */}
                                {showTracks && tracks.map((track) => {
                                  const trackKey = `${goal.id}:${track.id}`;
                                  const trackExpanded = expandedTracks[trackKey] !== false;
                                  const trackSection = goal.sections.find((s) => s.id === `track-${track.id}`);
                                  return (
                                    <div key={track.id} data-ui={`journal-track-${goal.id}-${track.id}`} className="space-y-0.5">
                                      <button data-ui={`journal-track-toggle-${goal.id}-${track.id}`} onClick={() => setExpandedTracks((p) => ({ ...p, [trackKey]: !trackExpanded }))} className="w-full group/tr flex items-center gap-1.5 px-2 py-1.5 hover:bg-panel/40 transition">
                                        <ChevronRight className={`w-3 h-3 text-muted shrink-0 transition-transform ${trackExpanded ? 'rotate-90' : ''}`} />
                                        <Layers className="w-3 h-3 text-mp/70 shrink-0" />
                                        <span data-ui={`journal-track-title-${goal.id}-${track.id}`} className="flex-1 text-left text-[11px] font-mono uppercase tracking-wider text-ink2 truncate">{track.title}</span>
                                        <span className="font-mono text-[9px] text-muted shrink-0">{track.actionables.length}</span>
                                      </button>
                                      {trackExpanded && (
                                        <div className="ml-4 pl-3 border-l border-line/60 space-y-0.5">
                                          {trackSection ? (
                                            renderSectionRow(goal, trackSection)
                                          ) : (
                                            <div className="px-2.5 py-1.5 text-[10px] text-muted italic">No log section yet</div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}

                                <button data-ui={`journal-add-section-${goal.id}`} onClick={() => handleAddSection(goal.id)} className="w-full text-left px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-wider text-muted hover:text-glow hover:bg-panel/50 flex items-center gap-1.5 transition">
                                  <Plus className="w-3 h-3" /> New section
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {(!store || store.goals.length === 0) && (
                        <div data-ui="journal-empty-goals" className="p-8 text-center text-muted flex flex-col items-center gap-2">
                          <Target className="w-6 h-6 text-line" />
                          <span className="text-xs">No goals yet.</span>
                          <button data-ui="journal-create-first-goal" onClick={handleAddGoal} className="text-[10px] font-mono uppercase tracking-wider text-glow hover:text-ink">Create your first goal</button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div data-ui="journal-search-results" className="p-2 space-y-1">
                      <div className="px-3 py-2 label">Results ({searchResults.length})</div>
                      {searchResults.map((r) => (
                        <button key={`${r.goalId}-${r.sectionId}`} data-ui={`journal-search-result-${r.sectionId}`} onClick={() => handleSelectSection(r.goalId, r.sectionId)} className="w-full text-left p-3 border border-transparent hover:bg-panel/50 hover:border-line flex flex-col gap-1 transition">
                          <span className="label text-[9px]">{r.goalTitle}</span>
                          <span className="text-xs font-semibold text-ink">{r.sectionTitle}</span>
                          {r.snippet && <p className="text-[11px] text-muted line-clamp-1">{r.snippet}</p>}
                        </button>
                      ))}
                      {searchResults.length === 0 && (
                        <div data-ui="journal-search-empty" className="p-8 text-center text-muted flex flex-col items-center gap-2">
                          <Search className="w-5 h-5 text-line" /><span className="text-xs">No matches</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Patterns rail: tag filters */
              <div data-ui="patterns-tag-filter-rail" className="flex-1 overflow-y-auto custom-scrollbar p-3">
                <div className="label mb-2">Filter by tag</div>
                <div className="flex flex-wrap gap-1.5">
                  <button data-ui="patterns-tag-filter-all" onClick={() => setTagFilter(null)} className={`text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 border transition ${!tagFilter ? 'border-glow/40 text-glow bg-glow/[0.06]' : 'border-line text-ink2 hover:text-ink'}`}>All ({patterns.length})</button>
                  {allTags.map((t) => (
                    <button key={t} data-ui={`patterns-tag-filter-${t}`} onClick={() => setTagFilter(t)} className={`text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 border transition ${tagFilter === t ? 'border-glow/40 text-glow bg-glow/[0.06]' : 'border-line text-ink2 hover:text-ink'}`}>{t}</button>
                  ))}
                  {allTags.length === 0 && <span className="text-xs text-muted">No tags yet.</span>}
                </div>
              </div>
            )}
            </aside>
          </>
        )}

        {/* Main content */}
        <main data-ui="app-main" className="flex-1 flex flex-col bg-void overflow-hidden relative">
          {surface === 'journal' ? renderJournal() : renderPatterns()}

          {/* Restore drawer */}
          {showBackups && surface === 'journal' && (
            <div data-ui="journal-restore-drawer" className="absolute inset-y-0 right-0 w-full sm:w-96 border-l border-line bg-void shadow-2xl z-40 flex flex-col animate-slide-in">
              <div data-ui="journal-restore-drawer-header" className="h-16 flex items-center justify-between px-6 border-b border-line">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-glow" />
                  <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-ink">Restore Points</h3>
                </div>
                <button data-ui="journal-restore-close" onClick={() => setShowBackups(false)} className="p-1 border border-line hover:border-lineglow text-ink2 hover:text-ink transition"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-4 border-b border-line">
                <Button data-ui="journal-create-restore-point" variant="sys" onClick={handleManualBackup} className="w-full py-2.5">
                  <Plus className="w-4 h-4" /> Create Restore Point
                </Button>
              </div>
              <div data-ui="journal-restore-list" className="flex-1 p-4 overflow-y-auto custom-scrollbar space-y-2">
                <div className="label mb-1">Available Points</div>
                {backups.map((bName) => {
                  const cleanName = bName.replace('journal-backup-', '').replace('.json', '');
                  const dateStr = cleanName.split('T')[0];
                  const timeStr = cleanName.split('T')[1]?.replace(/-/g, ':').substring(0, 8) || '';
                  return (
                    <div key={bName} data-ui={`journal-restore-item-${cleanName}`} className="p-3 bg-panel/50 border border-line flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <div className="flex flex-col">
                          <span className="text-xs font-semibold text-ink font-mono">{dateStr}</span>
                          <span className="text-[10px] font-mono text-muted mt-0.5">{timeStr}</span>
                        </div>
                        <span className="label text-[9px] border border-line px-1">POINT</span>
                      </div>
                      <div className="border-t border-line pt-2">
                        <button data-ui={`journal-restore-apply-${cleanName}`} onClick={() => handleRevertBackup(bName)} className="w-full text-[10px] font-mono uppercase tracking-wider py-1.5 border border-line hover:border-lineglow hover:text-ink text-ink2 transition flex items-center justify-center gap-1.5">
                          <FolderOpen className="w-3.5 h-3.5" /> Restore
                        </button>
                      </div>
                    </div>
                  );
                })}
                {backups.length === 0 && (
                  <div data-ui="journal-restore-empty" className="p-8 text-center text-muted flex flex-col items-center gap-2">
                    <Clock className="w-5 h-5 text-line" /><span className="text-xs">No restore points yet.</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Bottom tab bar (mobile) */}
      {!focusMode && (
        <nav data-ui="app-mobile-nav" className="md:hidden flex border-t border-line bg-void2 shrink-0">
          <button data-ui="mobile-nav-journal" onClick={() => setSurface('journal')} className={`flex-1 flex flex-col items-center gap-1 py-2.5 font-mono text-[10px] uppercase tracking-wider ${surface === 'journal' ? 'text-glow' : 'text-muted'}`}>
            <BookText className="w-5 h-5" /> Journal
          </button>
          <button data-ui="mobile-nav-patterns" onClick={() => setSurface('patterns')} className={`flex-1 flex flex-col items-center gap-1 py-2.5 font-mono text-[10px] uppercase tracking-wider ${surface === 'patterns' ? 'text-glow' : 'text-muted'}`}>
            <Radar className="w-5 h-5" /> Patterns
          </button>
        </nav>
      )}

      {/* Hunter System overlays */}
      {showStatus && (
        <StatusWindow
          levelInfo={levelInfo}
          streak={stats.streak}
          totalWords={stats.totalWords}
          totalEntries={stats.totalEntries}
          patternsTracked={patterns.length}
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
    </div>
  );

  // ---- Journal surface ----
  function renderJournal() {
    if (!activeSection || !activeGoal) {
      return (
        <div data-ui="journal-no-section-selected" className="flex-1 flex flex-col items-center justify-center text-muted gap-4 p-6">
          <BookText className="w-10 h-10 text-line" />
          <div className="text-center">
            <p className="font-display text-sm uppercase tracking-wider text-ink2">No section selected</p>
            <p className="text-xs text-muted mt-1 max-w-xs">Pick a section from the rail, or create a goal &amp; section to start writing. On mobile, open a section from the Journal list.</p>
          </div>
        </div>
      );
    }

    return (
      <div data-ui="journal-surface" className="flex-1 flex flex-col overflow-hidden">
        {/* Editor header */}
        <div data-ui="journal-editor-header" className={`border-b border-line flex items-center justify-between px-4 sm:px-6 py-3 shrink-0 gap-3 ${focusMode ? 'bg-void' : 'bg-panel/20'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-glow shrink-0" />
            <span data-ui="journal-editor-title" className="text-xs font-semibold text-ink truncate">
              {activeGoal.title}
              {activeTrack && (<><span className="text-muted"> / </span><span className="text-mp">{activeTrack.title}</span></>)}
              <span className="text-muted"> / </span>{displaySectionTitle(activeGoal, activeSection)}
            </span>
          </div>
          <div data-ui="journal-date-controls" className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline font-mono text-[11px] text-glow tracking-wider mr-1">{hudStamp(journalDate)}</span>
            <button data-ui="journal-prev-day" onClick={() => shiftJournalDay(-1)} className="w-7 h-7 border border-line hover:border-lineglow flex items-center justify-center text-ink2 transition" title="Previous day"><ChevronLeft className="w-3.5 h-3.5" /></button>
            <input data-ui="journal-date-input" type="date" value={journalDate} max={today} onChange={(e) => setJournalDate(e.target.value)} className="bg-panel border border-line text-[11px] py-1 px-2 text-ink focus:border-glow/40 outline-none transition" />
            <button data-ui="journal-next-day" onClick={() => shiftJournalDay(1)} disabled={journalDate >= today} className="w-7 h-7 border border-line hover:border-lineglow flex items-center justify-center text-ink2 transition disabled:opacity-30 disabled:pointer-events-none" title="Next day"><ChevronRight className="w-3.5 h-3.5" /></button>
            {journalDate !== today && (
              <button data-ui="journal-today-button" onClick={() => setJournalDate(today)} className="text-[10px] font-mono uppercase tracking-wider text-glow hover:text-ink px-2 py-1 hover:bg-glow/10 transition">Today</button>
            )}
            <button data-ui="journal-focus-toggle" onClick={() => setFocusMode((f) => !f)} title={focusMode ? 'Exit focus' : 'Focus mode'} className="w-7 h-7 border border-line hover:border-lineglow flex items-center justify-center text-ink2 hover:text-glow transition">
              {focusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* Editor */}
          <div data-ui="journal-editor-pane" className={`flex-1 flex flex-col overflow-hidden ${focusMode ? '' : 'lg:border-r border-line'}`}>
            <div data-ui="journal-entry-status-bar" className="px-4 sm:px-6 py-2 border-b border-line flex items-center justify-between shrink-0">
              <span className="label">{formatDateLabel(journalDate)}</span>
              <span className={`font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 border ${activeEntry?.content.trim() ? 'text-glow border-glow/30 bg-glow/10' : 'text-muted border-line'}`}>
                {activeEntry?.content.trim() ? 'Entry logged' : 'New entry'}
              </span>
            </div>
            <div className={`flex-1 overflow-y-auto custom-scrollbar ${focusMode ? 'flex justify-center' : ''}`}>
              <textarea
                data-ui="journal-entry-textarea"
                value={entryContent}
                onChange={(e) => handleEntryChange(activeGoal!.id, activeSection!.id, journalDate, e.target.value)}
                placeholder={`Write your ${formatDateLabel(journalDate)} entry for "${displaySectionTitle(activeGoal!, activeSection!)}"…`}
                autoFocus={focusMode}
                className={`w-full h-full min-h-[400px] bg-transparent text-ink placeholder-muted/60 outline-none resize-none leading-[1.9] border-0 focus:ring-0 p-6 ${focusMode ? 'max-w-2xl text-[17px]' : 'text-[15px]'}`}
              />
            </div>
            <div data-ui="journal-entry-footer" className="px-4 sm:px-6 py-2.5 border-t border-line flex items-center gap-5 shrink-0 label tabular-nums">
              <span>{wordCount(entryContent)} words</span>
              <span>{saveStatus === 'saving' ? 'saving…' : saveStatus === 'error' ? 'save failed — retrying' : 'autosaving'}</span>
              {focusMode && <span className="ml-auto text-glow">ESC · exit focus</span>}
            </div>
          </div>

          {/* Right column: history / preview (desktop, non-focus) */}
          {!focusMode && (
            <div data-ui="journal-right-panel" className="w-[360px] hidden lg:flex flex-col bg-panel/10 shrink-0">
              <div data-ui="journal-right-panel-tabs" className="p-2 border-b border-line flex items-center gap-1 shrink-0">
                <button data-ui="journal-panel-history-tab" onClick={() => setRightPanelMode('history')} className={`flex-1 py-1.5 flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-wider transition ${rightPanelMode === 'history' ? 'bg-panel text-glow' : 'text-muted hover:text-ink'}`}>
                  <Layers className="w-3.5 h-3.5" /> History ({sortedEntries.length})
                </button>
                <button data-ui="journal-panel-summary-tab" onClick={() => setRightPanelMode('summary')} className={`flex-1 py-1.5 flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-wider transition ${rightPanelMode === 'summary' ? 'bg-panel text-glow' : 'text-muted hover:text-ink'}`}>
                  <FileText className="w-3.5 h-3.5" /> Summary
                </button>
              </div>
              {rightPanelMode === 'history' ? (
                <div data-ui="journal-history-list" className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2">
                  {sortedEntries.length === 0 && (
                    <div data-ui="journal-history-empty" className="h-full flex flex-col items-center justify-center text-center text-muted gap-2 py-8">
                      <Layers className="w-5 h-5 text-line" /><span className="text-xs">No past entries yet.</span>
                    </div>
                  )}
                  {sortedEntries.map((entry) => (
                    <button key={entry.date} data-ui={`journal-history-item-${entry.date}`} onClick={() => setJournalDate(entry.date)} className={`w-full text-left p-3 border transition ${entry.date === journalDate ? 'bg-glow/[0.06] border-lineglow' : 'bg-panel/40 border-line hover:border-lineglow'}`}>
                      <div className="flex items-center justify-between mb-1 gap-2">
                        <span className="text-xs font-semibold text-ink truncate font-mono">{hudStamp(entry.date)}</span>
                        <span className="font-mono text-[9px] text-muted shrink-0">{wordCount(entry.content)}w</span>
                      </div>
                      <p className="text-[11px] text-muted line-clamp-2">{entry.content.trim() || 'Empty entry'}</p>
                    </button>
                  ))}
                </div>
              ) : (
                <div data-ui="journal-summary" className="flex-1 p-6 overflow-y-auto custom-scrollbar text-ink2">
                  {journalSummary.trim() ? (
                    <pre data-ui="journal-summary-content" className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-ink2">{journalSummary}</pre>
                  ) : (
                    <div data-ui="journal-summary-empty" className="h-full flex flex-col items-center justify-center text-center text-muted gap-2">
                      <FileText className="w-5 h-5 text-line" /><span className="text-xs">No entries yet — write your first entry to build the summary.</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---- Patterns surface ----
  function renderPatterns() {
    return (
      <div data-ui="patterns-surface" className="flex-1 overflow-y-auto custom-scrollbar">
        <div className="max-w-3xl mx-auto p-4 sm:p-6 lg:p-8">
          {/* Intro */}
          <div data-ui="patterns-intro" className="border-l-2 border-violet bg-violet/[0.06] px-4 py-3 mb-6">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-violet">Pattern Tracker</div>
            <p className="text-sm text-ink2 mt-1.5 leading-relaxed">
              Log a thought pattern the moment you notice it. When it recurs, log it again — repeats group together and your most frequent traps surface at the top.
            </p>
          </div>

          {/* Composer */}
          <div data-ui="patterns-composer" className="hud p-4 mb-4">
            <div className="label mb-2">New pattern</div>
            <textarea
              data-ui="patterns-new-textarea"
              value={newPatternText}
              onChange={(e) => setNewPatternText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleLogPattern(); }}
              placeholder="e.g. Before sleeping I keep consuming content until I'm burned out, then sleep"
              rows={2}
              className="w-full bg-void/60 border border-line focus:border-glow/40 p-3 text-sm text-ink placeholder-muted/70 outline-none resize-none transition leading-relaxed"
            />
            <div data-ui="patterns-tag-picker" className="flex flex-wrap gap-1.5 mt-3">
              {SUGGESTED_TAGS.map((t) => {
                const on = newPatternTags.includes(t);
                return (
                  <button key={t} data-ui={`patterns-tag-toggle-${t}`} onClick={() => toggleNewTag(t)} className={`chamfer-sm text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 border transition ${on ? 'border-glow/50 text-glow bg-glow/10' : 'border-line text-muted hover:text-ink2'}`}>
                    {on ? '✓ ' : '+ '}{t}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between mt-3 pt-3 border-t border-line">
              <span className="label">{saveIndicatorText()}</span>
              <Button data-ui="patterns-log-button" variant="sys" onClick={handleLogPattern} disabled={!newPatternText.trim()}>
                <Plus className="w-4 h-4" /> Log pattern <span className="hidden sm:inline text-muted normal-case tracking-normal ml-1 flex items-center gap-1"><CornerDownLeft className="w-3 h-3" />⌘</span>
              </Button>
            </div>
          </div>

          {/* Recurring traps */}
          {recurring.length > 0 && (
            <>
              <div data-ui="patterns-recurring-header" className="flex items-center gap-3 mt-8 mb-3">
                <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-warn">⚠ Recurring traps · {RECURRING_THRESHOLD}+ times</span>
                <span className="flex-1 h-px bg-line" />
              </div>
              {recurring.map((p) => <PatternCard key={p.id} p={p} hot />)}
            </>
          )}

          {/* Occasional / recently logged */}
          {occasional.length > 0 && (
            <>
              <div data-ui="patterns-logged-header" className="flex items-center gap-3 mt-8 mb-3">
                <span className="label">Logged</span>
                <span className="flex-1 h-px bg-line" />
              </div>
              {occasional.map((p) => <PatternCard key={p.id} p={p} />)}
            </>
          )}

          {patterns.length === 0 && (
            <div data-ui="patterns-empty" className="text-center text-muted flex flex-col items-center gap-3 py-16">
              <Radar className="w-8 h-8 text-line" />
              <span className="text-sm">No patterns logged yet.</span>
              <span className="text-xs text-muted max-w-xs">Notice a recurring thought or habit? Write it above — over time the traps you fall into most will rise to the top.</span>
            </div>
          )}

          {patterns.length > 0 && sortedPatterns.length === 0 && (
            <div data-ui="patterns-no-tag-matches" className="text-center text-muted py-16 text-sm">No patterns with tag “{tagFilter}”.</div>
          )}
        </div>
      </div>
    );
  }

  function saveIndicatorText() {
    if (patternSave === 'saving') return 'saving…';
    if (patternSave === 'saved') return 'saved';
    if (patternSave === 'error') return 'save failed';
    return `${patterns.length} logged · ${recurring.length} recurring`;
  }

  // ---- Pattern card ----
  function PatternCard({ p, hot }: { p: Pattern; hot?: boolean }) {
    const count = p.occurrences.length;
    const first = p.occurrences[0];
    const last = p.occurrences[p.occurrences.length - 1];
    // tiny recency sparkline: last up-to-8 occurrences bucketed as constant-height ticks
    const ticks = p.occurrences.slice(-8);
    return (
      <div data-ui={`pattern-card-${p.id}`} className={`hud card-frame-in p-4 mb-2.5 flex gap-4 items-start ${hot ? 'border-warn/40' : ''}`}>
        <div className="text-center shrink-0 min-w-[52px]">
          <div className={`font-mono text-2xl leading-none tabular-nums ${hot ? 'text-warn glow-text' : 'text-glow'}`}>{count}</div>
          <div className="label text-[9px] mt-1.5">{count === 1 ? 'time' : 'times'}</div>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[15px] text-ink leading-snug">{p.text}</p>
          {hot && ticks.length > 1 && (
            <div className="flex items-end gap-[3px] h-5 mt-2.5">
              {ticks.map((_, i) => <span key={i} className="w-[5px] bg-warn/70" style={{ height: `${40 + (i / Math.max(1, ticks.length - 1)) * 60}%` }} />)}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {p.tags.map((t) => (
              <span key={t} className="chamfer-sm font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 border border-mp/40 text-mp bg-mp/[0.08]">{t}</span>
            ))}
            <span className="font-mono text-[10px] text-muted tracking-wide">{first === last ? hudStamp(last) : `${hudStamp(first)} → ${hudStamp(last)}`}</span>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 shrink-0">
          <Button data-ui={`pattern-noticed-again-${p.id}`} variant="sys" size="sm" onClick={() => handleNoticedAgain(p.id)} title="Noticed again today" className="text-[10px] px-2.5 whitespace-nowrap">+1</Button>
          <button data-ui={`pattern-delete-${p.id}`} onClick={() => handleDeletePattern(p.id)} title="Delete" className="text-muted hover:text-hp p-1.5 border border-line hover:border-hp/40 transition flex justify-center"><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      </div>
    );
  }
}
