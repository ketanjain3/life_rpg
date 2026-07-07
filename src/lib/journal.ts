import fs from 'fs/promises';
import path from 'path';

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
}

export interface JournalStore {
  goals: Goal[];
}

export interface HabitLog {
  date: string; // YYYY-MM-DD
  completed: string[]; // list of completed habit IDs
}

const DATA_DIR = path.join(process.cwd(), '..');
const STORE_PATH = path.join(DATA_DIR, 'journal_data.json');
const LEGACY_TXT_PATH = path.join(DATA_DIR, 'self_reflection_journal.txt');
const BACKUP_DIR = path.join(DATA_DIR, '.journal_backups');
const HISTORY_PATH = path.join(DATA_DIR, 'journal_history.json');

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

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// One-time parser for the legacy flat "title:-\ncontent" text file, used only for migration.
function parseLegacyTxt(text: string): { id: string; title: string; content: string }[] {
  const lines = text.split(/\r?\n/);
  const sections: { id: string; title: string; content: string }[] = [];
  let current: { id: string; title: string; content: string } | null = null;
  let contentLines: string[] = [];
  const headerRegex = /^\s*([^:\n]+?)\s*:-\s*$/;
  const ids = new Set<string>();

  for (const line of lines) {
    const match = line.match(headerRegex);
    if (match) {
      if (current) {
        current.content = contentLines.join('\n').trim();
        sections.push(current);
      }
      const title = match[1].trim();
      current = { id: uniqueId(slugify(title), ids), title, content: '' };
      contentLines = [];
    } else if (current) {
      contentLines.push(line);
    } else if (line.trim() !== '') {
      current = { id: uniqueId('intro', ids), title: 'Introduction', content: '' };
      contentLines.push(line);
    }
  }
  if (current) {
    current.content = contentLines.join('\n').trim();
    sections.push(current);
  }
  return sections;
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function migrateFromLegacyTxt(): Promise<JournalStore> {
  if (!(await fileExists(LEGACY_TXT_PATH))) {
    return { goals: [{ id: 'general', title: 'General', sections: [] }] };
  }

  const legacyText = await fs.readFile(LEGACY_TXT_PATH, 'utf-8');
  const legacySections = parseLegacyTxt(legacyText);
  const today = todayStr();
  const nowIso = new Date().toISOString();

  const sections: JournalSection[] = legacySections.map((sec) => ({
    id: sec.id,
    title: sec.title,
    entries: sec.content ? [{ date: today, content: sec.content, updatedAt: nowIso }] : [],
  }));

  return {
    goals: [
      {
        id: 'general',
        title: 'General',
        sections,
      },
    ],
  };
}

export async function storeExists(): Promise<boolean> {
  return fileExists(STORE_PATH);
}

export async function readStore(): Promise<JournalStore> {
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.goals)) return parsed as JournalStore;
    throw new Error('Malformed journal store');
  } catch (error) {
    if (isNotFoundError(error)) {
      const migrated = await migrateFromLegacyTxt();
      await writeStore(migrated);
      return migrated;
    }
    throw error;
  }
}

export async function writeStore(store: JournalStore): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
}

export async function createBackup(store: JournalStore): Promise<string> {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFileName = `journal-backup-${timestamp}.json`;
  await fs.writeFile(path.join(BACKUP_DIR, backupFileName), JSON.stringify(store, null, 2), 'utf-8');
  return backupFileName;
}

export async function getBackupsList(): Promise<string[]> {
  try {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const files = await fs.readdir(BACKUP_DIR);
    return files
      .filter((f) => f.startsWith('journal-backup-') && f.endsWith('.json'))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

export async function readBackup(fileName: string): Promise<JournalStore> {
  const safeName = path.basename(fileName);
  const raw = await fs.readFile(path.join(BACKUP_DIR, safeName), 'utf-8');
  return JSON.parse(raw) as JournalStore;
}

export async function readHistoryFile(): Promise<HabitLog[]> {
  try {
    const data = await fs.readFile(HISTORY_PATH, 'utf-8');
    return JSON.parse(data) as HabitLog[];
  } catch {
    return [];
  }
}

export async function writeHistoryFile(history: HabitLog[]): Promise<void> {
  await fs.mkdir(path.dirname(HISTORY_PATH), { recursive: true });
  await fs.writeFile(HISTORY_PATH, JSON.stringify(history, null, 2), 'utf-8');
}
