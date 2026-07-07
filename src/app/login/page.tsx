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
      router.push('/app');
    }, 500);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-void text-ink px-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center gap-3 mb-8">
          <div className="w-12 h-12 rounded-[4px] border border-glow/70 flex items-center justify-center text-glow led">
            <BookText className="w-6 h-6" />
          </div>
          <div className="text-center">
            <h1 className="font-display text-2xl font-semibold uppercase tracking-[0.1em]">
              <span className="text-glow glow-text">RE</span>FLECT
            </h1>
            <p className="label mt-1.5">System · Authenticate</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="hud rounded-[4px] p-6 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="label block">Email</label>
            <div className="relative">
              <Mail className="absolute left-3 top-3 w-4 h-4 text-muted" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-void/60 border border-line focus:border-glow/40 rounded-[3px] py-2.5 pl-9 pr-4 text-sm text-ink placeholder-muted/70 outline-none transition"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="label block">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-3 w-4 h-4 text-muted" />
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-void/60 border border-line focus:border-glow/40 rounded-[3px] py-2.5 pl-9 pr-4 text-sm text-ink placeholder-muted/70 outline-none transition"
              />
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-xs text-hp bg-hp/5 border border-hp/20 px-3 py-2 rounded-[3px]">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex items-center justify-center gap-2 text-sm font-mono uppercase tracking-wider bg-glow/10 border border-glow/50 hover:bg-glow/20 disabled:opacity-60 text-glow py-2.5 rounded-[3px] transition"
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
