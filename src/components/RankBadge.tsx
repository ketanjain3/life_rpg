'use client';

import { LevelInfo, rankForLevel } from '@/lib/gamification';

export function RankBadge({ levelInfo, onClick }: { levelInfo: LevelInfo; onClick?: () => void }) {
  const rank = rankForLevel(levelInfo.level);
  const pct = Math.min(100, Math.round((levelInfo.xpIntoLevel / levelInfo.xpForNextLevel) * 100));

  return (
    <button
      onClick={onClick}
      title="Open Hunter Status"
      className="flex items-center gap-2.5 pl-3 border-l border-line group"
    >
      <div
        className="w-8 h-8 rounded-[3px] border flex items-center justify-center font-display font-bold text-sm shrink-0 transition group-hover:scale-105"
        style={{ borderColor: rank.color, color: rank.color, boxShadow: `0 0 10px ${rank.glow}` }}
      >
        {rank.label}
      </div>
      <div className="hidden sm:flex flex-col items-start min-w-[86px]">
        <span className="font-mono text-[10px] tracking-wider text-ink2 group-hover:text-ink transition">
          LV {levelInfo.level}
        </span>
        <div className="w-20 h-1 rounded-full bg-line overflow-hidden mt-0.5">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${pct}%`, background: rank.color, boxShadow: `0 0 6px ${rank.glow}` }}
          />
        </div>
      </div>
    </button>
  );
}
