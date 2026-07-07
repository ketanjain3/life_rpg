'use client';

import { X } from 'lucide-react';
import { LevelInfo, rankForLevel } from '@/lib/gamification';

export function StatusWindow({
  levelInfo,
  streak,
  totalWords,
  totalEntries,
  patternsTracked,
  onClose,
}: {
  levelInfo: LevelInfo;
  streak: number;
  totalWords: number;
  totalEntries: number;
  patternsTracked: number;
  onClose: () => void;
}) {
  const rank = rankForLevel(levelInfo.level);
  const pct = Math.min(100, Math.round((levelInfo.xpIntoLevel / levelInfo.xpForNextLevel) * 100));

  const stats = [
    { k: 'VIT', label: 'Vitality', v: Math.min(99, totalEntries), hint: 'Entries logged' },
    { k: 'INT', label: 'Intellect', v: Math.min(99, Math.round(totalWords / 100)), hint: 'Words written ÷ 100' },
    { k: 'PER', label: 'Perception', v: Math.min(99, patternsTracked * 3), hint: 'Patterns tracked ×3' },
    { k: 'DISC', label: 'Discipline', v: Math.min(99, streak * 4), hint: 'Day streak ×4' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-void/80 backdrop-blur-sm p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="hud rounded-[6px] w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: `0 0 60px -10px ${rank.glow}` }}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line bg-panel/40">
          <span className="label text-glow tracking-[0.22em]">『 Hunter Status 』</span>
          <button onClick={onClose} className="text-muted hover:text-ink transition">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          <div className="flex items-center gap-4">
            <div
              className="w-16 h-16 rounded-[4px] border-2 flex items-center justify-center font-display font-bold text-3xl shrink-0"
              style={{ borderColor: rank.color, color: rank.color, boxShadow: `0 0 20px ${rank.glow}` }}
            >
              {rank.label}
            </div>
            <div>
              <div className="font-display text-2xl font-bold uppercase tracking-wide text-ink">
                Level {levelInfo.level}
              </div>
              <div className="text-xs text-ink2 mt-0.5">{rank.title}</div>
            </div>
          </div>

          <div className="mt-5">
            <div className="flex justify-between font-mono text-[10px] text-muted mb-1">
              <span>XP</span>
              <span className="tabular-nums">
                {levelInfo.xpIntoLevel} / {levelInfo.xpForNextLevel}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-line overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${rank.color}, #fff)`, boxShadow: `0 0 8px ${rank.glow}` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 mt-6">
            {stats.map((s) => (
              <div key={s.k} className="border border-line rounded-[3px] p-3 bg-panel/40">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] tracking-wider text-glow">{s.k}</span>
                  <span className="font-mono text-sm font-bold text-ink tabular-nums">{s.v}</span>
                </div>
                <div className="w-full h-1 rounded-full bg-line overflow-hidden mt-2">
                  <div className="h-full bg-glow/70 rounded-full" style={{ width: `${Math.min(100, s.v)}%` }} />
                </div>
                <div className="text-[9px] text-muted mt-1.5">{s.hint}</div>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-muted mt-6 leading-relaxed text-center">
            Total XP earned: <span className="text-ink2 font-mono">{levelInfo.totalXp.toLocaleString()}</span>
          </p>
        </div>
      </div>
    </div>
  );
}
