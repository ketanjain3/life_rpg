'use client';

import { LevelInfo, rankForLevel } from '@/lib/gamification';

export function RankBadge({ levelInfo, onClick }: { levelInfo: LevelInfo; onClick?: () => void }) {
  const rank = rankForLevel(levelInfo.level);
  const pct = Math.min(100, Math.round((levelInfo.xpIntoLevel / levelInfo.xpForNextLevel) * 100));
  const lit = Math.round((pct / 100) * 10);

  return (
    <button
      data-ui="rank-badge"
      onClick={onClick}
      title="Open Hunter Status"
      className="flex items-center gap-2.5 pl-3 border-l border-line group"
    >
      <div
        className="chamfer-sm w-8 h-8 border flex items-center justify-center font-display font-bold text-sm shrink-0 transition group-hover:scale-105"
        style={{ borderColor: rank.color, color: rank.color, boxShadow: `0 0 10px ${rank.glow}` }}
      >
        {rank.label}
      </div>
      <div className="hidden sm:flex flex-col items-start min-w-[86px]">
        <span className="font-mono text-[10px] tracking-wider text-ink2 group-hover:text-ink transition">
          LV {levelInfo.level}
        </span>
        <div className="seg-track w-20 h-1.5 mt-1">
          {Array.from({ length: 10 }).map((_, i) => (
            <span
              key={i}
              className="seg-cell"
              style={
                i < lit
                  ? { background: rank.color, boxShadow: `0 0 5px ${rank.glow}` }
                  : undefined
              }
            />
          ))}
        </div>
      </div>
    </button>
  );
}
