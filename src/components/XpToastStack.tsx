'use client';

export interface XpToastItem {
  id: number;
  label: string;
  xp: number;
}

export function XpToastStack({ toasts }: { toasts: XpToastItem[] }) {
  return (
    <div data-ui="xp-toast-stack" className="fixed bottom-5 right-5 z-[90] flex flex-col gap-2 items-end pointer-events-none">
      {toasts.map((t) => (
        <div key={t.id} data-ui="xp-toast" className="hud chamfer px-4 py-2.5 flex items-center gap-2.5 xp-toast-in">
          <span className="font-mono text-sm font-bold text-glow glow-text">+{t.xp} XP</span>
          <span className="text-[11px] text-ink2">{t.label}</span>
        </div>
      ))}
    </div>
  );
}
