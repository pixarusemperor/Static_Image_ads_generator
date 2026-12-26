'use client';

import React, { useState } from 'react';
import { Lock, Loader2, ShieldAlert } from 'lucide-react';

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Enter your founder password.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError((data as { error?: string }).error || 'Invalid password');
        return;
      }
      const params = new URLSearchParams(window.location.search);
      const next = params.get('next') || '/';
      let safeNext = '/';
      if (next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')) {
        try {
          const parsed = new URL(next, window.location.origin);
          if (parsed.origin === window.location.origin) {
            safeNext = `${parsed.pathname}${parsed.search}${parsed.hash}`;
          }
        } catch {
          safeNext = '/';
        }
      }
      window.location.href = safeNext;
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0b0912] text-zinc-100 flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-2xl border border-indigo-500/20 bg-[#120f1f] p-6 shadow-2xl">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-sm font-black text-white">
            S
          </div>
          <div>
            <h1 className="text-base font-bold text-white leading-tight">SuperAds</h1>
            <p className="text-xs text-zinc-400">Founder Access</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <label htmlFor="founder-password" className="text-xs font-semibold text-zinc-300">
            Password
          </label>
          <input
            id="founder-password"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter SUPERADS_PASSWORD"
            className="min-h-[48px] w-full rounded-xl border border-zinc-700 bg-[#0b0914] px-4 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-indigo-500"
          />

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              <ShieldAlert size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-1 min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold text-white transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  );
}
