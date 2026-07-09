'use client';

import { useEffect } from 'react';
import { rankForLevel } from '@/lib/gamification';

export function LevelUpOverlay({
  level,
  rankChanged,
  onDone,
}: {
  level: number;
  rankChanged: boolean;
  onDone: () => void;
}) {
  const rank = rankForLevel(level);

  useEffect(() => {
    const t = setTimeout(onDone, 3600);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div data-ui="levelup-overlay" className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none">
      <div
        className="absolute inset-0 levelup-flash"
        style={{ background: `radial-gradient(circle at 50% 50%, ${rank.glow}, transparent 70%)` }}
      />
      <div
        data-ui="levelup-card"
        className="relative hud px-10 py-8 text-center levelup-pop"
        style={{ boxShadow: `0 0 80px -6px ${rank.glow}` }}
      >
        <div className="label text-glow tracking-[0.3em] mb-3">『 System 』</div>
        <div className="font-display text-4xl sm:text-5xl font-black uppercase tracking-wide text-ink glow-text levelup-shake">
          Level Up
        </div>
        <div className="mt-3 font-mono text-sm text-ink2">
          You have reached <span className="text-glow font-bold">Level {level}</span>
        </div>
        {rankChanged && (
          <div className="mt-4 pt-4 border-t border-line">
            <div className="font-display text-xl font-bold uppercase tracking-wide" style={{ color: rank.color }}>
              {rank.label}-Rank Hunter
            </div>
            <div className="text-[11px] text-muted mt-1">{rank.title}</div>
          </div>
        )}
      </div>
    </div>
  );
}
