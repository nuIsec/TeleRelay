'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Shield,
  Users,
  Smartphone,
  FileSpreadsheet,
  UserPlus,
  RefreshCw,
  LogOut,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Ban,
  Check,
} from 'lucide-react';
import type { AdminOverviewDTO } from '@/services/admin.service';

export function AdminDashboard({ adminEmail }: { adminEmail: string }) {
  const router = useRouter();
  const [data, setData] = useState<AdminOverviewDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<number | null>(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/overview', { cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        router.replace('/login-admin');
        return;
      }
      if (!res.ok) {
        throw new Error('تعذر تحميل بيانات الإدارة.');
      }
      const json = (await res.json()) as AdminOverviewDTO;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل البيانات.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/overview', { cache: 'no-store' })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          router.replace('/login-admin');
          return;
        }
        if (!res.ok) {
          throw new Error('تعذر تحميل بيانات الإدارة.');
        }
        const json = (await res.json()) as AdminOverviewDTO;
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل البيانات.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleToggleUser = async (userId: number, currentDisabled: boolean) => {
    setTogglingUserId(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ disabled: !currentDisabled }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setError(d.error || 'تعذر تحديث حالة المستخدم.');
      } else {
        await fetchOverview();
      }
    } catch {
      setError('تعذر الاتصال بالخادم.');
    } finally {
      setTogglingUserId(null);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    router.replace('/login-admin');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <Shield className="w-5 h-5 text-blue-800 dark:text-blue-400" aria-hidden="true" />
            <span className="font-bold text-lg whitespace-nowrap">TeleRelay Admin</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 font-mono">
              {adminEmail}
            </span>
            <button
              type="button"
              onClick={() => void fetchOverview()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تحديث</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:opacity-90 transition-opacity"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        {error && (
          <div
            role="alert"
            className="flex items-center gap-2.5 p-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 text-sm"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {loading && !data ? (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
              />
            ))}
          </div>
        ) : data ? (
          <>
            {/* Metrics Strip */}
            <section aria-label="إحصائيات المنصة" className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                  <span>المستخدمون المسجلون</span>
                  <Users className="w-4 h-4" aria-hidden="true" />
                </div>
                <p className="text-2xl font-bold font-mono tabular-nums">
                  {data.metrics.usersCount}
                </p>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                  <span>حسابات Telegram المرتبطة</span>
                  <Smartphone className="w-4 h-4" aria-hidden="true" />
                </div>
                <p className="text-2xl font-bold font-mono tabular-nums">
                  {data.metrics.telegramAccountsCount}
                </p>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                  <span>الحسابات المتصلة</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                </div>
                <p className="text-2xl font-bold font-mono tabular-nums">
                  {data.metrics.connectedTelegramAccounts}
                </p>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                  <span>عمليات استخراج IDs</span>
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                </div>
                <p className="text-2xl font-bold font-mono tabular-nums">
                  {data.metrics.extractionJobsCount}
                </p>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 col-span-2 lg:col-span-1">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                  <span>عمليات Add Members</span>
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                </div>
                <p className="text-2xl font-bold font-mono tabular-nums">
                  {data.metrics.invitationJobsCount}
                </p>
              </div>
            </section>

            {/* System Health */}
            <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <h2 className="text-base font-semibold mb-4">حالة الأنظمة والخدمات</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-sm">
                {[
                  {
                    label: 'MySQL',
                    ok: data.health.mysql.configured && data.health.mysql.ok,
                    detail: data.health.mysql.ok ? 'متصل' : data.health.mysql.error || 'غير متصل',
                  },
                  {
                    label: 'SMTP Mail',
                    ok: data.health.smtp.configured && data.health.smtp.ok,
                    detail: data.health.smtp.ok ? 'جاهز' : data.health.smtp.error || 'غير مهيأ',
                  },
                  {
                    label: 'Telegram MTProto',
                    ok: data.health.telegramMtproto.configured,
                    detail: data.health.telegramMtproto.configured ? 'مهيأ' : 'مفاتيح API ناقصة',
                  },
                  {
                    label: 'Google OAuth',
                    ok: data.health.googleOAuth.configured,
                    detail: data.health.googleOAuth.configured ? 'مهيأ' : 'بيانات OAuth ناقصة',
                  },
                  {
                    label: 'Encryption & Sessions',
                    ok: data.health.security.configured,
                    detail: data.health.security.configured ? 'نشط (AES-256-GCM)' : 'مفاتيح ناقصة',
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold">{item.label}</span>
                      {item.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-600" aria-hidden="true" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Users Table */}
            <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <h2 className="text-base font-semibold mb-4">إدارة المستخدمين</h2>
              {data.users.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  لا يوجد مستخدمون مسجلون بعد.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-right">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-3 font-medium">ID</th>
                        <th className="py-2.5 px-3 font-medium">البريد الإلكتروني</th>
                        <th className="py-2.5 px-3 font-medium">الاسم</th>
                        <th className="py-2.5 px-3 font-medium">الدور</th>
                        <th className="py-2.5 px-3 font-medium">حسابات Telegram</th>
                        <th className="py-2.5 px-3 font-medium">الحالة</th>
                        <th className="py-2.5 px-3 font-medium">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.users.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono tabular-nums">{u.id}</td>
                          <td className="py-2.5 px-3 font-mono text-xs">{u.email}</td>
                          <td className="py-2.5 px-3">{u.name || '—'}</td>
                          <td className="py-2.5 px-3">{u.role === 'admin' ? 'مدير' : 'مستخدم'}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">
                            {u.telegramAccountCount}
                          </td>
                          <td className="py-2.5 px-3">
                            {u.isDisabled ? (
                              <span className="text-red-600 dark:text-red-400 font-medium">
                                معطل
                              </span>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                نشط
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {u.role !== 'admin' ? (
                              <button
                                type="button"
                                disabled={togglingUserId === u.id}
                                onClick={() => void handleToggleUser(u.id, u.isDisabled)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                              >
                                {u.isDisabled ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>تفعيل</span>
                                  </>
                                ) : (
                                  <>
                                    <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>تعطيل</span>
                                  </>
                                )}
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Telegram Accounts Status */}
            <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <h2 className="text-base font-semibold mb-4">حالة حسابات Telegram المرتبطة</h2>
              {data.telegramAccounts.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  لا توجد حسابات Telegram مرتبطة حاليًا.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-right">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-3 font-medium">ID</th>
                        <th className="py-2.5 px-3 font-medium">المستخدم</th>
                        <th className="py-2.5 px-3 font-medium">الهاتف (مخفي)</th>
                        <th className="py-2.5 px-3 font-medium">حالة الاتصال</th>
                        <th className="py-2.5 px-3 font-medium">حالة المصادقة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.telegramAccounts.map((acc) => (
                        <tr key={acc.id}>
                          <td className="py-2.5 px-3 font-mono tabular-nums">{acc.id}</td>
                          <td className="py-2.5 px-3 font-mono text-xs">{acc.userEmail}</td>
                          <td className="py-2.5 px-3 font-mono" dir="ltr">
                            {acc.maskedPhone}
                          </td>
                          <td className="py-2.5 px-3">{acc.connectionStatus}</td>
                          <td className="py-2.5 px-3">{acc.authStatus}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Audit Logs */}
            <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <h2 className="text-base font-semibold mb-4">سجل أحداث وأخطاء التطبيق</h2>
              {data.auditLogs.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">لا توجد سجلات مسجلة.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2 px-3 font-medium">الوقت</th>
                        <th className="py-2 px-3 font-medium">المستوى</th>
                        <th className="py-2 px-3 font-medium">التصنيف</th>
                        <th className="py-2 px-3 font-medium">الرسالة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString('ar-EG')}
                          </td>
                          <td className="py-2 px-3 font-mono">{log.level}</td>
                          <td className="py-2 px-3 font-mono">{log.category}</td>
                          <td className="py-2 px-3">{log.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
