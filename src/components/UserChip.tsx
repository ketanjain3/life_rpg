'use client';

import { MockUser } from '@/lib/auth';

// Each account gets a stable accent color derived from its email, so
// switching users is visually unmistakable across the whole app.
const PALETTE = [
  { color: '#00e5f0', glow: 'rgba(0,229,240,0.5)' }, // neon cyan
  { color: '#7ea8ff', glow: 'rgba(126,168,255,0.5)' }, // electric blue
  { color: '#ffd546', glow: 'rgba(255,213,70,0.5)' }, // system gold
  { color: '#5fe38a', glow: 'rgba(95,227,138,0.5)' }, // hunter green
  { color: '#ff9de2', glow: 'rgba(255,157,226,0.5)' }, // magenta
  { color: '#ffb4ab', glow: 'rgba(255,180,171,0.5)' }, // critical red
];

export function userAccent(email: string) {
  let h = 0;
  for (let i = 0; i < email.length; i++) h = (h * 31 + email.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function UserChip({ user }: { user: MockUser }) {
  const accent = userAccent(user.email.toLowerCase());
  const initial = (user.name?.[0] ?? user.email[0] ?? '?').toUpperCase();
  return (
    <div data-ui="user-chip" className="flex items-center gap-2" title={user.email}>
      <span
        className="chamfer-sm w-7 h-7 border flex items-center justify-center font-display font-bold text-xs shrink-0"
        style={{ borderColor: accent.color, color: accent.color, boxShadow: `0 0 8px ${accent.glow}` }}
      >
        {initial}
      </span>
      <span className="hidden sm:inline text-xs font-medium text-ink2 max-w-[120px] truncate">{user.name}</span>
    </div>
  );
}
