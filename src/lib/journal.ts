import fs from 'fs/promises';
import path from 'path';
import type { GoalSystem, Actionable, Track } from './actionables';
import { normalizeTracks, isDefaultOnlyTracks } from './actionables';
import { resolveUserDir } from './userData';

export interface JournalEntry {
  date: string; // YYYY-MM-DD
  content: string;
  updatedAt: string; // ISO timestamp
}

export interface JournalSection {
  id: string;
  title: string;
  entries: JournalEntry[]; // at most one entry per date
}

export interface Goal {
  id: string;
  title: string;
  sections: JournalSection[];
  /** Heuristics/system diagnosis captured during onboarding. */
  system?: GoalSystem;
  /** Sub-areas of the goal, each holding its own actionables. */
  tracks?: Track[];
  /** @deprecated Legacy flat list — lifted into a default track on read. */
  actionables?: Actionable[];
}

export interface JournalStore {
  goals: Goal[];
}

export interface HabitLog {
  date: string; // YYYY-MM-DD
  completed: string[]; // list of completed habit IDs
}

// All journal data is per-user: <repo>/users/<email-slug>/…
async function storePath(user: string): Promise<string> {
  return path.join(await resolveUserDir(user), 'journal_data.json');
}
async function backupDir(user: string): Promise<string> {
  return path.join(await resolveUserDir(user), '.journal_backups');
}
async function historyPath(user: string): Promise<string> {
  return path.join(await resolveUserDir(user), 'journal_history.json');
}

export function slugify(title: string): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return base || `item-${Math.random().toString(36).slice(2, 8)}`;
}

export function uniqueId(base: string, existingIds: Set<string>): string {
  let id = base;
  let n = 2;
  while (existingIds.has(id)) {
    id = `${base}-${n}`;
    n++;
  }
  existingIds.add(id);
  return id;
}

function isNotFoundError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as NodeJS.ErrnoException).code === 'ENOENT';
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function storeExists(user: string): Promise<boolean> {
  return fileExists(await storePath(user));
}

/**
 * Mirror a goal's tracks into its journal sections so each track has its own
 * place to write. Renamed tracks rename their section; removed tracks leave
 * their section (and entries) untouched. Default-only goals stay as-is.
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

/**
 * Normalize goals on read: lift legacy flat `actionables` into `tracks`, and
 * keep journal sections in sync with tracks. The healed shape persists on the
 * next full-store write.
 */
function migrateStoreShape(store: JournalStore): JournalStore {
  return {
    ...store,
    goals: store.goals.map((g) => {
      const tracks = normalizeTracks(g);
      const { actionables: _legacy, ...rest } = g;
      return { ...rest, tracks, sections: syncTrackSections(g.sections, tracks) };
    }),
  };
}

export async function readStore(user: string): Promise<JournalStore> {
  try {
    const raw = await fs.readFile(await storePath(user), 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.goals)) return migrateStoreShape(parsed as JournalStore);
    throw new Error('Malformed journal store');
  } catch (error) {
    if (isNotFoundError(error)) {
      // Brand-new user: empty store → onboarding will populate it.
      const empty: JournalStore = { goals: [] };
      await writeStore(user, empty);
      return empty;
    }
    throw error;
  }
}

export async function writeStore(user: string, store: JournalStore): Promise<void> {
  const p = await storePath(user);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(store, null, 2), 'utf-8');
}

export async function createBackup(user: string, store: JournalStore): Promise<string> {
  const dir = await backupDir(user);
  await fs.mkdir(dir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFileName = `journal-backup-${timestamp}.json`;
  await fs.writeFile(path.join(dir, backupFileName), JSON.stringify(store, null, 2), 'utf-8');
  return backupFileName;
}

export async function getBackupsList(user: string): Promise<string[]> {
  try {
    const dir = await backupDir(user);
    await fs.mkdir(dir, { recursive: true });
    const files = await fs.readdir(dir);
    return files
      .filter((f) => f.startsWith('journal-backup-') && f.endsWith('.json'))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

export async function readBackup(user: string, fileName: string): Promise<JournalStore> {
  const safeName = path.basename(fileName);
  const raw = await fs.readFile(path.join(await backupDir(user), safeName), 'utf-8');
  return migrateStoreShape(JSON.parse(raw) as JournalStore);
}

export async function readHistoryFile(user: string): Promise<HabitLog[]> {
  try {
    const data = await fs.readFile(await historyPath(user), 'utf-8');
    return JSON.parse(data) as HabitLog[];
  } catch {
    return [];
  }
}

export async function writeHistoryFile(user: string, history: HabitLog[]): Promise<void> {
  const p = await historyPath(user);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(history, null, 2), 'utf-8');
}
