'use client';

import { CheckCircle2, Circle } from 'lucide-react';

export interface QuestItem {
  id: string;
  label: string;
  done: boolean;
  xp: number;
}

export function DailyQuests({ quests }: { quests: QuestItem[] }) {
  const doneCount = quests.filter((q) => q.done).length;
  return (
    <div className="p-3 border-b border-line">
      <div className="label mb-2 flex items-center justify-between">
        <span>Daily Quest</span>
        <span className={doneCount === quests.length ? 'text-glow' : ''}>
          {doneCount}/{quests.length}
        </span>
      </div>
      <div className="space-y-1.5">
        {quests.map((q) => (
          <div
            key={q.id}
            className={`flex items-center gap-2 px-2.5 py-2 rounded-[3px] border text-xs transition ${
              q.done ? 'border-glow/30 bg-glow/[0.06] text-ink2' : 'border-line text-ink2'
            }`}
          >
            {q.done ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-glow shrink-0" />
            ) : (
              <Circle className="w-3.5 h-3.5 text-muted shrink-0" />
            )}
            <span className={`flex-1 ${q.done ? 'line-through decoration-glow/40' : ''}`}>{q.label}</span>
            <span className="font-mono text-[9px] text-muted shrink-0">+{q.xp}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
