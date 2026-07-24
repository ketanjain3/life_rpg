'use client';

import { createContext, useCallback, useContext, useRef, useState } from 'react';

interface XpToast {
  id: number;
  label: string;
  xp: number;
}

interface ToastApi {
  /** Show a "+N XP · label" toast that auto-dismisses. */
  pushXp: (label: string, xp: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Access the toast queue. Must be used under <ToastProvider>. */
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within <ToastProvider>');
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<XpToast[]>([]);
  const nextId = useRef(0);

  const pushXp = useCallback((label: string, xp: number) => {
    const id = nextId.current++;
    setToasts((prev) => [...prev, { id, label, xp }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  return (
    <ToastContext.Provider value={{ pushXp }}>
      {children}
      <div
        data-ui="xp-toast-stack"
        className="fixed bottom-5 right-5 z-[90] flex flex-col gap-2 items-end pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            data-ui="xp-toast"
            className="hud chamfer px-4 py-2.5 flex items-center gap-2.5 xp-toast-in"
          >
            <span className="font-mono text-sm font-bold text-glow glow-text">+{t.xp} XP</span>
            <span className="text-[11px] text-ink2">{t.label}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
