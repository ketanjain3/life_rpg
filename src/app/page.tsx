'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookText,
  Radar,
  ArrowRight,
  Target,
  Sparkles,
  Eye,
  History,
  Shield,
  Zap,
  Layers,
  ChevronDown,
  Puzzle as PuzzleIcon,
} from 'lucide-react';
import { getMockUser } from '@/lib/auth';

/* ---------------------------------------------------------------
   Animated constellation field — the "video" layer.
   A living particle mesh drawn on <canvas>, with links that fade
   in by proximity and a soft parallax pull toward the cursor.
   Pure math, no assets: crisp on every display, on-brand glow.
--------------------------------------------------------------- */
function Constellation() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let w = 0;
    let h = 0;
    let dpr = 1;

    type P = { x: number; y: number; vx: number; vy: number; r: number; hue: number };
    let pts: P[] = [];
    const mouse = { x: -9999, y: -9999, ax: 0, ay: 0 };

    function seed() {
      const count = Math.min(120, Math.floor((w * h) / 14000));
      pts = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.18,
        vy: (Math.random() - 0.5) * 0.18,
        r: Math.random() * 1.6 + 0.5,
        hue: Math.random() < 0.78 ? 194 : 252, // cyan-dominant, violet accents
      }));
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas!.clientWidth;
      h = canvas!.clientHeight;
      canvas!.width = w * dpr;
      canvas!.height = h * dpr;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    }

    function frame() {
      ctx!.clearRect(0, 0, w, h);
      // ease the parallax offset toward the cursor
      mouse.ax += ((mouse.x === -9999 ? w / 2 : mouse.x) - w / 2 - mouse.ax) * 0.03;
      mouse.ay += ((mouse.y === -9999 ? h / 2 : mouse.y) - h / 2 - mouse.ay) * 0.03;
      const ox = mouse.ax * 0.02;
      const oy = mouse.ay * 0.02;

      for (const p of pts) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
      }

      // links
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i];
          const b = pts[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 130) {
            const alpha = (1 - dist / 130) * 0.5;
            ctx!.strokeStyle = `rgba(0, 229, 240, ${alpha * 0.5})`;
            ctx!.lineWidth = 0.6;
            ctx!.beginPath();
            ctx!.moveTo(a.x + ox, a.y + oy);
            ctx!.lineTo(b.x + ox, b.y + oy);
            ctx!.stroke();
          }
        }
      }

      // nodes
      for (const p of pts) {
        const near = Math.hypot(p.x - mouse.x, p.y - mouse.y) < 140;
        const col = p.hue === 194 ? '0, 229, 240' : '126, 168, 255';
        ctx!.beginPath();
        ctx!.arc(p.x + ox, p.y + oy, near ? p.r * 1.8 : p.r, 0, Math.PI * 2);
        ctx!.fillStyle = `rgba(${col}, ${near ? 0.95 : 0.6})`;
        ctx!.shadowBlur = near ? 12 : 6;
        ctx!.shadowColor = `rgba(${col}, 0.8)`;
        ctx!.fill();
      }
      ctx!.shadowBlur = 0;
      raf = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener('resize', resize);
    const onMove = (e: MouseEvent) => {
      const rect = canvas!.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
    };
    const onLeave = () => {
      mouse.x = -9999;
      mouse.y = -9999;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseleave', onLeave);

    if (reduce) {
      // draw a single static frame
      frame();
      cancelAnimationFrame(raf);
    } else {
      raf = requestAnimationFrame(frame);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" aria-hidden />;
}

/* ---------------------------------------------------------------
   Brand mark — a pentagon "lock" with a puzzle-tab notch and a
   glowing core, echoing the hero centerpiece at monogram scale.
--------------------------------------------------------------- */
function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path
        d="M12 2 L21.5 8.9 L17.9 20.1 H6.1 L2.5 8.9 Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="20.1" r="2.3" fill="currentColor" />
      <circle cx="12" cy="11.6" r="1.7" fill="currentColor" opacity="0.85" />
    </svg>
  );
}

/* ---------------------------------------------------------------
   Blue Lock centerpiece — a locked pentagon of counter-rotating
   rings at the heart of the hero, echoing the "egoist" prison
   pentagon: layered geometry, a glowing core, and vertex nodes
   that read like a targeting reticle. Pure SVG, no assets.
--------------------------------------------------------------- */
function pentagonPoints(r: number, cx = 200, cy = 200) {
  return Array.from({ length: 5 }, (_, i) => {
    const ang = ((360 / 5) * i - 90) * (Math.PI / 180);
    return `${cx + r * Math.cos(ang)},${cy + r * Math.sin(ang)}`;
  }).join(' ');
}

function BlueLockPentagon() {
  const outerR = 168;
  const midR = 128;
  const innerR = 88;

  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none" aria-hidden>
      <svg viewBox="0 0 400 400" className="bluelock-glow w-[104vw] sm:w-[78vw] max-w-[620px] aspect-square">
        <defs>
          <radialGradient id="bl-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#7ea8ff" stopOpacity="0.5" />
            <stop offset="60%" stopColor="#00e5f0" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#00e5f0" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="200" cy="200" r="120" fill="url(#bl-core)" />

        {/* outer ring — slow clockwise */}
        <g className="bluelock-ring-a" style={{ transformBox: 'fill-box', transformOrigin: '50% 50%' }}>
          <polygon points={pentagonPoints(outerR)} fill="none" stroke="#7ea8ff" strokeWidth="1" opacity="0.55" />
          {Array.from({ length: 5 }).map((_, i) => {
            const ang = ((360 / 5) * i - 90) * (Math.PI / 180);
            const x = 200 + outerR * Math.cos(ang);
            const y = 200 + outerR * Math.sin(ang);
            return <circle key={i} cx={x} cy={y} r="3.2" fill="#7ea8ff" className="dot-glow" />;
          })}
        </g>

        {/* mid ring — slow counter-clockwise, the "lock" layer */}
        <g className="bluelock-ring-b" style={{ transformBox: 'fill-box', transformOrigin: '50% 50%' }}>
          <polygon points={pentagonPoints(midR)} fill="none" stroke="#00e5f0" strokeWidth="1.6" opacity="0.75" />
          {Array.from({ length: 5 }).map((_, i) => {
            const ang = ((360 / 5) * i - 90 + 36) * (Math.PI / 180);
            const x = 200 + midR * Math.cos(ang);
            const y = 200 + midR * Math.sin(ang);
            return <circle key={i} cx={x} cy={y} r="2.4" fill="#00e5f0" opacity="0.9" />;
          })}
        </g>

        {/* inner ring — static, pulsing */}
        <polygon
          points={pentagonPoints(innerR)}
          fill="none"
          stroke="#00e5f0"
          strokeWidth="1"
          opacity="0.4"
          className="bluelock-pulse"
        />

        {/* spokes tying the rings to the core, like a lock's tumblers */}
        {Array.from({ length: 5 }).map((_, i) => {
          const ang = ((360 / 5) * i - 90) * (Math.PI / 180);
          const x1 = 200 + innerR * Math.cos(ang);
          const y1 = 200 + innerR * Math.sin(ang);
          const x2 = 200 + 40 * Math.cos(ang);
          const y2 = 200 + 40 * Math.sin(ang);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7ea8ff" strokeWidth="0.6" opacity="0.3" />;
        })}
      </svg>
    </div>
  );
}

/* Scattered puzzle-piece accents drifting around the pentagon —
   the "traps" and "patterns" of the app, literalized as puzzle
   pieces still finding where they lock in. */
function PuzzleFloaters() {
  const pieces = [
    { top: '16%', left: '8%', size: 30, rot: -18, delay: 0, dur: 7.5 },
    { top: '66%', left: '11%', size: 22, rot: 22, delay: 0.6, dur: 8.5 },
    { top: '22%', left: '88%', size: 26, rot: 14, delay: 0.3, dur: 7 },
    { top: '70%', left: '86%', size: 20, rot: -28, delay: 0.9, dur: 9 },
    { top: '44%', left: '3%', size: 16, rot: 40, delay: 1.2, dur: 6.5 },
    { top: '40%', left: '95%', size: 18, rot: -12, delay: 0.4, dur: 8 },
  ];
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden>
      {pieces.map((p, i) => (
        <div key={i} className="absolute" style={{ top: p.top, left: p.left, transform: `rotate(${p.rot}deg)` }}>
          <PuzzleIcon
            className="puzzle-float text-glow/35"
            style={{ width: p.size, height: p.size, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }}
            strokeWidth={1.2}
          />
        </div>
      ))}
    </div>
  );
}

/* Reveal-on-scroll wrapper. Adds `.in` when the element enters view. */
function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            (e.target as HTMLElement).style.animationDelay = `${delay}ms`;
            e.target.classList.add('in');
            obs.unobserve(e.target);
          }
        });
      },
      { threshold: 0.18 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [delay]);
  return (
    <div ref={ref} className={`reveal ${className}`}>
      {children}
    </div>
  );
}

/* Typewriter tagline for the hero readout. */
function Typewriter({ phrases }: { phrases: string[] }) {
  const [text, setText] = useState('');
  const [idx, setIdx] = useState(0);
  const [del, setDel] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setText(phrases[0]);
      return;
    }
    const full = phrases[idx % phrases.length];
    let t: ReturnType<typeof setTimeout>;
    if (!del && text === full) {
      t = setTimeout(() => setDel(true), 1900);
    } else if (del && text === '') {
      setDel(false);
      setIdx((i) => i + 1);
    } else {
      t = setTimeout(
        () => setText(del ? full.slice(0, text.length - 1) : full.slice(0, text.length + 1)),
        del ? 34 : 62
      );
    }
    return () => clearTimeout(t);
  }, [text, del, idx, phrases]);

  return (
    <span>
      {text}
      <span className="land-caret">▋</span>
    </span>
  );
}

const CHAR_DELAY = 55;

export default function Landing() {
  const router = useRouter();
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    setHasSession(!!getMockUser());
  }, []);

  const enter = () => router.push(hasSession ? '/dashboard' : '/login');
  const wordmark = 'REFLECT'.split('');

  return (
    <div data-ui="landing-page" className="relative min-h-screen bg-void text-ink overflow-x-hidden">
      {/* ====== Sticky HUD nav ====== */}
      <header data-ui="landing-nav" className="fixed top-0 inset-x-0 z-50 border-b border-line/70 bg-void/60 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="chamfer-sm w-7 h-7 border border-glow/70 flex items-center justify-center text-glow led">
              <LogoMark className="w-3.5 h-3.5" />
            </div>
            <span className="font-display text-base font-semibold tracking-[0.14em] uppercase">
              <span className="text-glow glow-text">RE</span>FLECT
            </span>
          </div>
          <nav className="hidden md:flex items-center gap-7 font-mono text-[11px] uppercase tracking-[0.18em] text-ink2">
            <a href="#write" className="hover:text-glow transition">Write</a>
            <a href="#notice" className="hover:text-glow transition">Notice</a>
            <a href="#surface" className="hover:text-glow transition">Surface</a>
          </nav>
          <button
            data-ui="landing-nav-enter"
            onClick={enter}
            className="btn-sys chamfer-sm text-[11px] font-mono uppercase tracking-[0.16em] px-4 py-1.5 flex items-center gap-2"
          >
            {hasSession ? 'Open app' : 'Enter'} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* ====== HERO ====== */}
      <section data-ui="landing-hero" className="relative min-h-screen flex flex-col items-center justify-center px-4 pt-14 overflow-hidden">
        {/* motion layers */}
        <Constellation />
        <BlueLockPentagon />
        <div className="absolute inset-0 land-grid pointer-events-none" style={{ animation: 'land-grid-drift 22s linear infinite' }} aria-hidden />
        <div className="land-scanline" style={{ animation: 'land-scan 7s ease-in-out infinite' }} aria-hidden />
        <PuzzleFloaters />
        {/* vignette so text stays legible over the field */}
        <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(60% 60% at 50% 45%, transparent, rgba(5,7,15,0.72) 100%)' }} aria-hidden />

        <div className="relative z-10 flex flex-col items-center text-center max-w-3xl">
          <div
            className="mb-7 inline-flex items-center gap-2 rounded-full border border-line bg-void2/60 px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.24em] text-ink2"
            style={{ animation: 'land-fade-up 0.8s ease 0.1s both' }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-glow dot-glow" />
            System online · a journal that watches back
          </div>

          <h1 className="font-display font-bold uppercase leading-[0.9] tracking-[0.02em] text-[19vw] sm:text-[15vw] md:text-[10rem]">
            <span className="land-sheen" style={{ animation: 'land-sheen 6s ease-in-out infinite' }}>
              {wordmark.map((c, i) => (
                <span
                  key={i}
                  className="land-title-char"
                  style={{ animationDelay: `${0.25 + i * (CHAR_DELAY / 1000)}s` }}
                >
                  {c}
                </span>
              ))}
            </span>
          </h1>

          <p
            className="mt-6 font-mono text-sm sm:text-base text-ink2 h-6 tracking-wide"
            style={{ animation: 'land-fade-up 0.8s ease 0.7s both' }}
          >
            <Typewriter
              phrases={[
                'Write the day down.',
                'Catch the thought that keeps returning.',
                'Watch your patterns surface.',
              ]}
            />
          </p>

          <p
            className="mt-6 max-w-xl text-[15px] leading-relaxed text-muted"
            style={{ animation: 'land-fade-up 0.8s ease 0.95s both' }}
          >
            Reflect is a daily journal fused with a thought-pattern tracker. You write,
            you log the traps you fall into — and the ones you repeat rise to the top,
            impossible to ignore.
          </p>

          <div
            className="mt-9 flex flex-col sm:flex-row items-center gap-3"
            style={{ animation: 'land-fade-up 0.8s ease 1.15s both' }}
          >
            <button
              data-ui="landing-hero-cta"
              onClick={enter}
              className="btn-sys chamfer group flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.18em] px-7 py-3.5 led"
            >
              {hasSession ? 'Continue reflecting' : 'Begin the log'}
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
            <a
              data-ui="landing-hero-secondary"
              href="#write"
              className="chamfer flex items-center gap-2 border border-line hover:border-lineglow text-ink2 hover:text-ink font-mono text-xs uppercase tracking-[0.18em] px-6 py-3.5 transition"
            >
              See how it works
            </a>
          </div>
        </div>

        <a
          href="#problem"
          className="absolute bottom-7 left-1/2 -translate-x-1/2 z-10 text-muted hover:text-glow transition flex flex-col items-center gap-1"
          style={{ animation: 'land-float 3s ease-in-out infinite' }}
          aria-label="Scroll"
        >
          <span className="label text-[9px]">Scroll</span>
          <ChevronDown className="w-4 h-4" />
        </a>
      </section>

      {/* ====== THE PROBLEM ====== */}
      <section data-ui="landing-problem" id="problem" className="relative py-28 sm:py-36 px-4">
        <div className="max-w-3xl mx-auto text-center">
          <Reveal>
            <div className="label mb-5 text-glow">Prologue</div>
          </Reveal>
          <Reveal delay={80}>
            <h2 className="font-display text-3xl sm:text-5xl font-semibold uppercase tracking-tight leading-tight">
              The same thought comes back.
              <br />
              <span className="text-muted">You just never see the loop.</span>
            </h2>
          </Reveal>
          <Reveal delay={160}>
            <p className="mt-7 text-ink2 text-base sm:text-lg leading-relaxed max-w-2xl mx-auto">
              Avoidance. Catastrophizing. The 1 a.m. scroll that ends in burnout. These
              patterns are quiet because they repeat somewhere memory can&rsquo;t reach.
              Reflect turns writing into a record — and the record into a mirror.
            </p>
          </Reveal>

          {/* looping thought orbit */}
          <Reveal delay={240} className="mt-14">
            <div className="relative mx-auto w-full max-w-md aspect-[2/1]">
              <svg viewBox="0 0 400 200" className="w-full h-full">
                <defs>
                  <linearGradient id="loopg" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#00e5f0" stopOpacity="0.1" />
                    <stop offset="0.5" stopColor="#00e5f0" stopOpacity="0.9" />
                    <stop offset="1" stopColor="#7ea8ff" stopOpacity="0.1" />
                  </linearGradient>
                </defs>
                <ellipse
                  cx="200"
                  cy="100"
                  rx="150"
                  ry="70"
                  fill="none"
                  stroke="url(#loopg)"
                  strokeWidth="1.5"
                  strokeDasharray="4 6"
                  className="land-float"
                />
                {['Avoid', 'Repeat', 'Forget'].map((t, i) => {
                  const ang = (i / 3) * Math.PI * 2 - Math.PI / 2;
                  const x = 200 + Math.cos(ang) * 150;
                  const y = 100 + Math.sin(ang) * 70;
                  return (
                    <g key={t}>
                      <circle cx={x} cy={y} r="5" fill="#00e5f0" opacity="0.9" />
                      <text
                        x={x}
                        y={y - 12}
                        textAnchor="middle"
                        className="fill-ink2"
                        style={{ font: '600 11px var(--font-mono)', letterSpacing: '0.1em' }}
                      >
                        {t.toUpperCase()}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ====== CHAPTER 01 — WRITE ====== */}
      <StorySection
        id="write"
        chapter="Chapter 01"
        icon={<BookText className="w-4 h-4" />}
        title="Write the day down."
        body="Structure your journal by the goals that matter — each with its own sections. Pick a date, start typing. Every keystroke autosaves, and restore points keep your past selves safe."
        bullets={['Goals → sections → daily entries', 'Autosave + one-click restore points', 'Focus mode strips everything but the page']}
        mock={<WriteMock />}
      />

      {/* ====== CHAPTER 02 — NOTICE ====== */}
      <StorySection
        id="notice"
        chapter="Chapter 02"
        icon={<Radar className="w-4 h-4" />}
        title="Catch it the moment you notice."
        body="See yourself reaching for an old habit? Log the pattern in one line and tag it. Notice it again tomorrow — Reflect groups the repeat instead of duplicating it, quietly counting."
        bullets={['One-line capture with smart tags', 'Repeats auto-group and increment', 'Nothing to organize — just notice']}
        mock={<NoticeMock />}
        flip
      />

      {/* ====== CHAPTER 03 — SURFACE ====== */}
      <StorySection
        id="surface"
        chapter="Chapter 03"
        icon={<Eye className="w-4 h-4" />}
        title="Your patterns surface themselves."
        body="Log the same trap three times and it climbs into “Recurring.” The mirror fills in on its own — the loops you couldn't see from inside now sit at the top of the screen, ranked by how often you fall in."
        bullets={['Most-frequent traps rise to the top', 'Recency sparklines show the trend', 'Filter the whole history by tag']}
        mock={<SurfaceMock />}
      />

      {/* ====== FEATURE GRID ====== */}
      <section data-ui="landing-features" className="relative py-24 px-4">
        <div className="max-w-5xl mx-auto">
          <Reveal>
            <div className="text-center mb-14">
              <div className="label text-glow mb-3">The system</div>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold uppercase tracking-tight">
                Built like an instrument
              </h2>
            </div>
          </Reveal>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { icon: <Target />, t: 'Goal-scoped journals', d: 'Organize entries under the goals you actually care about.' },
              { icon: <Zap />, t: 'Autosave, always', d: 'Type freely — every change persists within a heartbeat.' },
              { icon: <History />, t: 'Restore points', d: 'Snapshot your journal and roll back anytime.' },
              { icon: <Radar />, t: 'Pattern tracker', d: 'Turn fleeting self-awareness into a counted record.' },
              { icon: <Sparkles />, t: 'Recency sparklines', d: 'See at a glance whether a trap is heating up or fading.' },
              { icon: <Shield />, t: 'Yours alone', d: 'A private, single-world dark HUD made for honest writing.' },
            ].map((f, i) => (
              <Reveal key={f.t} delay={i * 70} className="reveal-zoom">
                <div data-ui={`landing-feature-${f.t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`} className="hud p-5 h-full hover:border-lineglow transition group">
                  <div className="chamfer-sm w-9 h-9 border border-glow/40 text-glow flex items-center justify-center mb-4 group-hover:led transition">
                    {React.cloneElement(f.icon, { className: 'w-4 h-4' })}
                  </div>
                  <h3 className="font-display text-lg font-semibold uppercase tracking-wide text-ink">{f.t}</h3>
                  <p className="text-sm text-ink2 mt-2 leading-relaxed">{f.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ====== FINAL CTA ====== */}
      <section data-ui="landing-final-cta" className="relative py-28 px-4 overflow-hidden">
        <div className="absolute inset-0 land-grid opacity-40 pointer-events-none" aria-hidden />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: 'radial-gradient(50% 60% at 50% 50%, rgba(77,214,255,0.10), transparent 70%)' }}
          aria-hidden
        />
        <Reveal className="relative max-w-2xl mx-auto text-center">
          <div className="hud px-6 sm:px-12 py-14">
            <div className="chamfer w-12 h-12 mx-auto border border-glow/70 flex items-center justify-center text-glow led mb-6">
              <LogoMark className="w-6 h-6" />
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-semibold uppercase tracking-tight leading-tight">
              Start the log today.
            </h2>
            <p className="mt-5 text-ink2 max-w-md mx-auto leading-relaxed">
              A few honest lines a day. In a week, you&rsquo;ll start seeing the shape of
              your own mind.
            </p>
            <button
              data-ui="landing-final-cta-button"
              onClick={enter}
              className="btn-sys chamfer group mt-9 inline-flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.18em] px-8 py-4 led"
            >
              {hasSession ? 'Open Reflect' : 'Enter Reflect'}
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
            <p className="mt-5 label text-[10px] normal-case tracking-normal text-muted">
              Demo mode — any email &amp; password signs you in.
            </p>
          </div>
        </Reveal>
      </section>

      {/* ====== FOOTER ====== */}
      <footer data-ui="landing-footer" className="border-t border-line py-8 px-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-ink2">
            <LogoMark className="w-4 h-4 text-glow" />
            <span className="font-display text-sm font-semibold uppercase tracking-[0.14em]">
              <span className="text-glow">RE</span>FLECT
            </span>
          </div>
          <p className="label normal-case tracking-normal text-muted text-[11px]">
            A journal that watches back · {new Date().getFullYear()}
          </p>
        </div>
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------
   Story section — alternating layout with a live mockup.
--------------------------------------------------------------- */
function StorySection({
  id,
  chapter,
  icon,
  title,
  body,
  bullets,
  mock,
  flip,
}: {
  id: string;
  chapter: string;
  icon: React.ReactNode;
  title: string;
  body: string;
  bullets: string[];
  mock: React.ReactNode;
  flip?: boolean;
}) {
  return (
    <section data-ui={`landing-story-${id}`} id={id} className="relative py-20 sm:py-28 px-4 scroll-mt-16">
      <div
        className={`max-w-5xl mx-auto grid lg:grid-cols-2 gap-10 lg:gap-16 items-center ${
          flip ? 'lg:[&>*:first-child]:order-2' : ''
        }`}
      >
        <Reveal>
          <div>
            <div className="flex items-center gap-2.5 mb-5">
              <span className="chamfer-sm w-8 h-8 border border-glow/50 text-glow flex items-center justify-center">
                {icon}
              </span>
              <span className="label text-glow">{chapter}</span>
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold uppercase tracking-tight leading-[1.05]">
              {title}
            </h2>
            <p className="mt-5 text-ink2 text-base leading-relaxed">{body}</p>
            <ul className="mt-6 space-y-2.5">
              {bullets.map((b) => (
                <li key={b} className="flex items-start gap-2.5 text-sm text-ink">
                  <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-glow dot-glow shrink-0" />
                  {b}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
        <Reveal delay={120}>
          <div className="land-float">{mock}</div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------
   Live mini-mockups — miniature, animated echoes of the real UI.
--------------------------------------------------------------- */
function MockFrame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div data-ui={`landing-mock-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`} className="hud overflow-hidden">
      <div className="h-9 border-b border-line flex items-center gap-2 px-3.5 bg-panel/40">
        <span className="w-2 h-2 rounded-full bg-hp/60" />
        <span className="w-2 h-2 rounded-full bg-warn/60" />
        <span className="w-2 h-2 rounded-full bg-glow/60" />
        <span className="ml-2 label text-[9px]">{label}</span>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

function WriteMock() {
  return (
    <MockFrame label="Journal · Deep Work / Mornings">
      <div className="flex gap-3">
        <div className="w-24 shrink-0 space-y-1.5">
          {[
            { t: 'Deep Work', on: true },
            { t: 'Health', on: false },
            { t: 'Relationships', on: false },
          ].map((g) => (
            <div
              key={g.t}
              className={`flex items-center gap-1.5 px-2 py-1.5 border text-[9px] font-mono uppercase tracking-wider ${
                g.on ? 'border-lineglow text-glow bg-glow/[0.06]' : 'border-transparent text-muted'
              }`}
            >
              <Target className="w-2.5 h-2.5" />
              <span className="truncate">{g.t}</span>
            </div>
          ))}
        </div>
        <div className="flex-1 min-w-0 border-l border-line pl-3">
          <div className="flex items-center justify-between mb-2">
            <span className="label text-[9px]">2026.07.07 · TUE</span>
            <span className="font-mono text-[8px] text-glow border border-glow/30 bg-glow/10 px-1.5 py-0.5 uppercase">
              Autosaving
            </span>
          </div>
          <div className="space-y-1.5 text-[11px] leading-relaxed text-ink2">
            <TypedLine text="Started the morning without the phone." delay={0} />
            <TypedLine text="Ideas came faster than usual — kept the momentum." delay={1400} />
            <div className="flex items-center gap-1 pt-1">
              <span className="w-1.5 h-3 bg-glow/70 inline-block" style={{ animation: 'land-caret 1s steps(1) infinite' }} />
            </div>
          </div>
        </div>
      </div>
    </MockFrame>
  );
}

function TypedLine({ text, delay }: { text: string; delay: number }) {
  const [shown, setShown] = useState('');
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setShown(text);
      return;
    }
    let i = 0;
    let interval: ReturnType<typeof setInterval>;
    const start = setTimeout(() => {
      interval = setInterval(() => {
        i++;
        setShown(text.slice(0, i));
        if (i >= text.length) clearInterval(interval);
      }, 34);
    }, delay);
    return () => {
      clearTimeout(start);
      clearInterval(interval);
    };
  }, [text, delay]);
  return <p>{shown}</p>;
}

function NoticeMock() {
  return (
    <MockFrame label="Patterns · Capture">
      <div className="space-y-3">
        <div className="bg-void/60 border border-line p-3">
          <div className="label text-[9px] mb-1.5">New pattern</div>
          <p className="text-[11px] text-ink leading-relaxed">
            Before sleeping I keep scrolling until I&rsquo;m burned out, then can&rsquo;t sleep.
          </p>
          <div className="flex flex-wrap gap-1 mt-2.5">
            {['Late night', 'Avoidance'].map((t) => (
              <span
                key={t}
                className="font-mono text-[8px] uppercase tracking-wider px-1.5 py-0.5 border border-glow/50 text-glow bg-glow/10"
              >
                ✓ {t}
              </span>
            ))}
          </div>
        </div>
        <div className="flex justify-end">
          <span className="font-mono text-[9px] uppercase tracking-wider bg-glow/10 border border-glow/50 text-glow px-3 py-1.5 inline-flex items-center gap-1.5 pulse">
            + Log pattern
          </span>
        </div>
      </div>
    </MockFrame>
  );
}

function SurfaceMock() {
  const bars = [90, 60, 72, 45, 80, 55, 95, 70];
  return (
    <MockFrame label="Patterns · Recurring traps">
      <div className="space-y-2.5">
        {[
          { n: 7, t: 'Late-night doomscroll → burnout', tags: ['Late night'], hot: true },
          { n: 4, t: 'Assume the worst before asking', tags: ['Catastrophizing'], hot: true },
          { n: 2, t: 'Sunk-cost on a dead project', tags: ['Sunk cost'], hot: false },
        ].map((p, i) => (
          <div
            key={p.t}
            className={`hud p-2.5 flex gap-3 items-center ${p.hot ? 'border-warn/40' : ''}`}
          >
            <div className="text-center shrink-0 w-8">
              <div className={`font-mono text-lg leading-none ${p.hot ? 'text-warn glow-text' : 'text-glow'}`}>
                {p.n}
              </div>
              <div className="label text-[7px] mt-0.5">times</div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-ink leading-snug truncate">{p.t}</p>
              {p.hot && (
                <div className="flex items-end gap-[2px] h-4 mt-1.5">
                  {bars.slice(0, 6 - i).map((hgt, bi) => (
                    <span
                      key={bi}
                      className="w-[4px] bg-warn/70 land-bar"
                      style={{ height: `${hgt}%`, animationDelay: `${bi * 90}ms` }}
                    />
                  ))}
                </div>
              )}
            </div>
            <span className="font-mono text-[8px] uppercase tracking-wider px-1.5 py-0.5 border border-lineglow text-glow bg-glow/[0.06] shrink-0">
              {p.tags[0]}
            </span>
          </div>
        ))}
        <div className="flex items-center gap-2 pt-1">
          <Layers className="w-3 h-3 text-muted" />
          <span className="label text-[8px]">Sorted by frequency · updated live</span>
        </div>
      </div>
    </MockFrame>
  );
}
