import fs from 'fs/promises';
import path from 'path';

// Wallet of lifetime XP plus a ledger of reward keys already granted, so a
// given action (e.g. "wrote today's entry") can only ever pay out once.
export interface GamificationState {
  totalXp: number;
  claimedRewards: string[];
}

const DATA_DIR = path.join(process.cwd(), '..');
const STORE_PATH = path.join(DATA_DIR, 'gamification_data.json');

function isNotFoundError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as NodeJS.ErrnoException).code === 'ENOENT';
}

export async function readGamificationStore(): Promise<GamificationState> {
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.totalXp === 'number' && Array.isArray(parsed.claimedRewards)) {
      return parsed as GamificationState;
    }
    throw new Error('Malformed gamification store');
  } catch (error) {
    if (isNotFoundError(error)) {
      const empty: GamificationState = { totalXp: 0, claimedRewards: [] };
      await writeGamificationStore(empty);
      return empty;
    }
    throw error;
  }
}

export async function writeGamificationStore(store: GamificationState): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
}
