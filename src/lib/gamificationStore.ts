import fs from 'fs/promises';
import path from 'path';
import { resolveUserDir } from './userData';

// Wallet of lifetime XP plus a ledger of reward keys already granted, so a
// given action (e.g. "wrote today's entry") can only ever pay out once.
export interface GamificationState {
  totalXp: number;
  claimedRewards: string[];
}

async function storePath(user: string): Promise<string> {
  return path.join(await resolveUserDir(user), 'gamification_data.json');
}

function isNotFoundError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as NodeJS.ErrnoException).code === 'ENOENT';
}

export async function readGamificationStore(user: string): Promise<GamificationState> {
  try {
    const raw = await fs.readFile(await storePath(user), 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.totalXp === 'number' && Array.isArray(parsed.claimedRewards)) {
      return parsed as GamificationState;
    }
    throw new Error('Malformed gamification store');
  } catch (error) {
    if (isNotFoundError(error)) {
      const empty: GamificationState = { totalXp: 0, claimedRewards: [] };
      await writeGamificationStore(user, empty);
      return empty;
    }
    throw error;
  }
}

export async function writeGamificationStore(user: string, store: GamificationState): Promise<void> {
  const p = await storePath(user);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(store, null, 2), 'utf-8');
}
