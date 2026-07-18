import fs from 'fs/promises';
import path from 'path';
import { resolveUserDir } from './userData';

// A recurring thought pattern / "trap" the user has noticed about themselves.
// Each time it recurs, another date is pushed onto `occurrences`, so the count
// and recency drive which traps surface as most frequent.
export interface Pattern {
  id: string;
  text: string;
  tags: string[];
  occurrences: string[]; // YYYY-MM-DD, one per time it was noticed (newest last)
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export interface PatternStore {
  patterns: Pattern[];
}

async function storePath(user: string): Promise<string> {
  return path.join(await resolveUserDir(user), 'patterns_data.json');
}

function isNotFoundError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as NodeJS.ErrnoException).code === 'ENOENT';
}

export async function readPatternStore(user: string): Promise<PatternStore> {
  try {
    const raw = await fs.readFile(await storePath(user), 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.patterns)) return parsed as PatternStore;
    throw new Error('Malformed pattern store');
  } catch (error) {
    if (isNotFoundError(error)) {
      const empty: PatternStore = { patterns: [] };
      await writePatternStore(user, empty);
      return empty;
    }
    throw error;
  }
}

export async function writePatternStore(user: string, store: PatternStore): Promise<void> {
  const p = await storePath(user);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(store, null, 2), 'utf-8');
}
