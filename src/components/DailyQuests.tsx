'use client';

import { CheckCircle2, Circle } from 'lucide-react';

export interface QuestItem {
  id: string;
  label: string;
  done: boolean;
  xp: number;
}

// Each quest maps to a pillar; its left edge line carries the pillar colour.
const PILLAR_COLOR: Record<string, string> = {
  write: '#00e5f0', // MIND — neon cyan
  pattern: '#7ea8ff', // SKILL — electric blue
};

export function DailyQuests({ quests }: { quests: QuestItem[] }) {
  const doneCount = quests.filter((q) => q.done).length;
  return (
    <div data-ui="daily-quests" className="p-3 border-b border-line">
      <div className="label mb-2 flex items-center justify-between">
        <span>Daily Quest</span>
        <span className={doneCount === quests.length ? 'text-glow' : ''}>
          {doneCount}/{quests.length}
        </span>
      </div>
      <div className="space-y-1.5">
        {quests.map((q) => {
          const color = PILLAR_COLOR[q.id] ?? '#00e5f0';
          return (
            <div
              key={q.id}
              data-ui={`daily-quest-${q.id}`}
              className={`relative flex items-center gap-2 pl-3 pr-2.5 py-2 border text-xs transition ${
                q.done ? 'border-line/70 bg-panel/30 text-ink2' : 'border-line text-ink2'
              }`}
              style={{ borderLeft: `2px solid ${color}`, boxShadow: q.done ? `inset 6px 0 12px -10px ${color}` : undefined }}
            >
              {q.done ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color }} />
              ) : (
                <Circle className="w-3.5 h-3.5 text-muted shrink-0" />
              )}
              <span className={`flex-1 ${q.done ? 'line-through decoration-glow/40' : ''}`}>{q.label}</span>
              <span className="font-mono text-[9px] text-muted shrink-0">+{q.xp}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
