// Pure XP/level/rank calculations — safe to import from client or server.

export interface RankDef {
  label: string;
  min: number;
  max: number;
  color: string;
  glow: string;
  title: string;
}

export const RANKS: RankDef[] = [
  { label: 'E', min: 1, max: 9, color: '#849495', glow: 'rgba(132,148,149,0.55)', title: 'Awakened Novice' },
  { label: 'D', min: 10, max: 19, color: '#5fe38a', glow: 'rgba(95,227,138,0.55)', title: 'Steady Hunter' },
  { label: 'C', min: 20, max: 29, color: '#00e5f0', glow: 'rgba(0,229,240,0.55)', title: 'Pattern Tracker' },
  { label: 'B', min: 30, max: 39, color: '#7ea8ff', glow: 'rgba(126,168,255,0.55)', title: 'Mind Cartographer' },
  { label: 'A', min: 40, max: 49, color: '#ffd546', glow: 'rgba(255,213,70,0.55)', title: 'Self-Aware Ascendant' },
  { label: 'S', min: 50, max: Infinity, color: '#ffb4ab', glow: 'rgba(255,180,171,0.6)', title: 'Shadow Monarch of the Mind' },
];

export function rankForLevel(level: number): RankDef {
  return RANKS.find((r) => level >= r.min && level <= r.max) ?? RANKS[RANKS.length - 1];
}

export function xpToReachNextLevel(level: number): number {
  return Math.round(100 + (level - 1) * 42);
}

export interface LevelInfo {
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  totalXp: number;
}

export function computeLevel(totalXp: number): LevelInfo {
  let level = 1;
  let remaining = Math.max(0, Math.floor(totalXp));
  while (remaining >= xpToReachNextLevel(level)) {
    remaining -= xpToReachNextLevel(level);
    level++;
  }
  return { level, xpIntoLevel: remaining, xpForNextLevel: xpToReachNextLevel(level), totalXp };
}
