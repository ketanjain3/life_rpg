import fs from 'fs/promises';
import path from 'path';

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

const DATA_DIR = path.join(process.cwd(), '..');
const STORE_PATH = path.join(DATA_DIR, 'patterns_data.json');

function isNotFoundError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as NodeJS.ErrnoException).code === 'ENOENT';
}

export async function readPatternStore(): Promise<PatternStore> {
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.patterns)) return parsed as PatternStore;
    throw new Error('Malformed pattern store');
  } catch (error) {
    if (isNotFoundError(error)) {
      const empty: PatternStore = { patterns: [] };
      await writePatternStore(empty);
      return empty;
    }
    throw error;
  }
}

export async function writePatternStore(store: PatternStore): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
}
