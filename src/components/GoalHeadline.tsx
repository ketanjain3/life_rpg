'use client';

import React, { useEffect, useRef, useState } from 'react';

/* ------------------------------------------------------------------
   GoalHeadline — the "GOAL: <title>" heading, but loaded like a game
   asset. The title decodes from scrambled glyphs (left-to-right), a
   cyan scanline sweeps the frame, then it flares and locks into place.
   Replays on mount, so landing on each goal's screen re-runs it.
------------------------------------------------------------------ */

const GLYPHS = 'ABCDEFGHIJKLMNPQRSTUVWXYZ0123456789#%&/\\<>*+=?';

function randGlyph(): string {
  return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
}

// Ease so the decode starts slow and rushes to completion — reads as a
// system racing to resolve the last few bytes.
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

interface Props {
  title: string;
  /** Total decode duration in ms. */
  duration?: number;
  className?: string;
}

export default function GoalHeadline({ title, duration = 950, className = '' }: Props) {
  const upper = title.toUpperCase();
  const [display, setDisplay] = useState(upper);
  const [locked, setLocked] = useState(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !upper) {
      setDisplay(upper);
      setLocked(true);
      return;
    }

    setLocked(false);
    const chars = upper.split('');
    const start = performance.now();

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const revealCount = Math.floor(easeOutCubic(p) * chars.length);
      setDisplay(
        chars
          .map((c, i) => (c === ' ' ? ' ' : i < revealCount ? c : randGlyph()))
          .join('')
      );
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setDisplay(upper);
        setLocked(true);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [upper, duration]);

  return (
    <div data-ui="goal-headline" className={`relative ${className}`}>
      {/* One-shot scanline sweep while loading */}
      {!locked && <span aria-hidden className="goal-scan" />}

      {/* The heading itself */}
      <h2 className="font-display text-2xl sm:text-3xl font-semibold uppercase tracking-tight">
        <span className="text-muted">Goal:</span>{' '}
        <span
          className={`goal-decode glow-text ${locked ? 'goal-decode-locked text-glow' : 'text-glow-soft'}`}
        >
          {display}
        </span>
        {!locked && <span aria-hidden className="goal-caret" />}
      </h2>
    </div>
  );
}
