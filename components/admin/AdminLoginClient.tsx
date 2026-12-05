'use client';

import React, { useState } from 'react';
import { Lock, Mail, CheckCircle2, AlertCircle } from 'lucide-react';

interface AdminLoginClientProps {
  initialStatus?: string | null;
}

export function AdminLoginClient({ initialStatus }: AdminLoginClientProps) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    initialStatus === 'invalid_or_expired'
      ? 'رابط الدخول غير صالح أو منتهي الصلاحية أو تم استخدامه مسبقًا.'
      : initialStatus === 'rate_limited'
        ? 'تم تجاوز عدد المحاولات المسموح به. يرجى الانتظار.'
        : null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const trimmed = email.trim();
    if (!trimmed) {
      setError('يرجى إدخال البريد الإلكتروني.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/magic-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email: trimmed }),
      });

      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'تعذر معالجة الطلب.');
      } else {
        setMessage(
          data.message ||
            'إذا كان البريد الإلكتروني مؤهلًا لاستقبال رابط الدخول، فسيتم إرسال تعليمات الدخول إليه.'
        );
      }
    } catch {
      setError('حدث خطأ في الاتصال بالخادم.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-md p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              دخول الإدارة
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              رابط تحقق مؤقت لمرة واحدة عبر البريد الإلكتروني
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-email-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              البريد الإلكتروني
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="admin-email-input"
                type="email"
                required
                autoComplete="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@domain.com"
                className="w-full pr-10 pl-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-60 text-white transition-colors cursor-pointer"
          >
            {loading ? 'جاري الإرسال...' : 'إرسال رابط الدخول'}
          </button>
        </form>

        {message && (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 text-sm leading-relaxed"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 text-sm leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
}
