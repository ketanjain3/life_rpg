'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookText, Mail, Lock, AlertCircle, LogIn } from 'lucide-react';
import { setMockUser } from '@/lib/auth';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password.trim()) {
      setError('Enter an email and password to continue.');
      return;
    }
    setIsSubmitting(true);
    setTimeout(() => {
      const name = email.split('@')[0] || 'Reflector';
      setMockUser({ name, email: email.trim() });
      router.push('/dashboard');
    }, 500);
  };

  return (
    <div data-ui="login-screen" className="login-glitch-flicker relative min-h-screen flex items-center justify-center bg-void text-ink px-4 overflow-hidden">
      <div className="login-halftone" aria-hidden="true" />

      <div className="relative w-full max-w-sm">
        <div data-ui="login-brand" className="flex flex-col items-center gap-3 mb-8">
          <div className="chamfer w-12 h-12 border border-glow/70 flex items-center justify-center text-glow led">
            <BookText className="w-6 h-6" />
          </div>
          <div className="text-center">
            <h1 data-text="REFLECT" className="login-glitch-title font-display text-2xl font-semibold uppercase tracking-[0.1em]">
              <span className="text-glow glow-text">RE</span>FLECT
            </h1>
            <p className="label mt-1.5">System · Authenticate</p>
          </div>
        </div>

        <form data-ui="login-form" onSubmit={handleSubmit} className="hud card-frame-in p-6 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="label block">Email</label>
            <div className="input-field relative">
              <Mail className="absolute left-1 top-3 w-4 h-4 text-muted" />
              <input
                data-ui="login-email-input"
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-sys w-full py-2.5 pl-7 pr-4 text-sm text-ink placeholder-muted/70 transition"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="label block">Password</label>
            <div className="input-field relative">
              <Lock className="absolute left-1 top-3 w-4 h-4 text-muted" />
              <input
                data-ui="login-password-input"
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="input-sys w-full py-2.5 pl-7 pr-4 text-sm text-ink placeholder-muted/70 transition"
              />
            </div>
          </div>

          {error && (
            <div data-ui="login-error" className="flex items-center gap-2 text-xs text-hp bg-hp/5 border border-hp/20 px-3 py-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}
            </div>
          )}

          <button
            data-ui="login-submit-button"
            type="submit"
            disabled={isSubmitting}
            className="btn-sys chamfer w-full flex items-center justify-center gap-2 text-sm font-mono uppercase tracking-wider py-2.5"
          >
            <LogIn className="w-4 h-4" />
            {isSubmitting ? 'Connecting…' : 'Enter'}
          </button>

          <p className="text-center label text-[10px] normal-case tracking-normal text-muted">
            Demo mode — any email &amp; password will sign you in.
          </p>
        </form>
      </div>
    </div>
  );
}
