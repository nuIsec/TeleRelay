'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Download,
  Square,
  Play,
  AlertCircle,
  CheckCircle2,
  Users,
} from 'lucide-react';
import type { PublicTelegramAccount } from '@/services/telegram-account.service';
import type { ExtractionJobDTO } from '@/services/extraction.service';
import type { InspectedChatInfo } from '@/services/telegram-mtproto.service';

interface ExtractIdsPanelProps {
  accounts: PublicTelegramAccount[];
  latestSseJob: ExtractionJobDTO | null;
}

export function ExtractIdsPanel({ accounts, latestSseJob }: ExtractIdsPanelProps) {
  const authorizedAccounts = accounts.filter((a) => a.authStatus === 'authorized');
  const activeDefault =
    authorizedAccounts.find((a) => a.isActiveForOps)?.id ?? authorizedAccounts[0]?.id ?? 0;

  const [selectedAccountId, setSelectedAccountId] = useState<number>(activeDefault);
  const effectiveAccountId = selectedAccountId || activeDefault;
  const [targetInput, setTargetInput] = useState('');
  const [previewInfo, setPreviewInfo] = useState<InspectedChatInfo | null>(null);
  const [fetchedJobs, setFetchedJobs] = useState<ExtractionJobDTO[]>([]);
  const [inspecting, setInspecting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/jobs/extract', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok || !active) return;
        const data = (await res.json()) as { jobs: ExtractionJobDTO[] };
        if (active) setFetchedJobs(data.jobs);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const jobs = useMemo(() => {
    if (!latestSseJob) return fetchedJobs;
    const idx = fetchedJobs.findIndex((j) => j.id === latestSseJob.id);
    if (idx === -1) return [latestSseJob, ...fetchedJobs];
    const next = [...fetchedJobs];
    next[idx] = latestSseJob;
    return next;
  }, [fetchedJobs, latestSseJob]);

  const activeJob = jobs[0] || null;
  const isRunning = activeJob?.status === 'running' || activeJob?.status === 'pending';

  const handleInspect = async () => {
    setError(null);
    if (!targetInput.trim()) {
      setError('أدخل رابط القناة أو الجروب أو اسم المستخدم أولًا.');
      return;
    }
    setInspecting(true);
    try {
      const res = await fetch('/api/telegram/channel-info', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          target: targetInput.trim(),
          accountId: effectiveAccountId || undefined,
        }),
      });
      const data = (await res.json()) as { info?: InspectedChatInfo; error?: string };
      if (!res.ok || !data.info) {
        setError(data.error || 'تعذر جلب معلومات القناة أو الجروب.');
        setPreviewInfo(null);
      } else {
        setPreviewInfo(data.info);
      }
    } catch {
      setError('حدث خطأ أثناء الاتصال بالخادم.');
    } finally {
      setInspecting(false);
    }
  };

  const handleStartExtraction = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!targetInput.trim()) {
      setError('أدخل رابط القناة أو الجروب.');
      return;
    }
    setStarting(true);
    try {
      const res = await fetch('/api/jobs/extract', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          target: targetInput.trim(),
          accountId: effectiveAccountId || undefined,
        }),
      });
      const data = (await res.json()) as { job?: ExtractionJobDTO; error?: string };
      if (!res.ok || !data.job) {
        setError(data.error || 'تعذر بدء عملية الاستخراج.');
      } else {
        setFetchedJobs((prev) => [data.job!, ...prev]);
      }
    } catch {
      setError('حدث خطأ أثناء بدء الاستخراج.');
    } finally {
      setStarting(false);
    }
  };

  const handleStop = async (jobId: number) => {
    setStopping(true);
    try {
      const res = await fetch(`/api/jobs/extract/${jobId}/stop`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (res.ok) {
        const data = (await res.json()) as { job: ExtractionJobDTO };
        setFetchedJobs((prev) => prev.map((j) => (j.id === jobId ? data.job : j)));
      }
    } finally {
      setStopping(false);
    }
  };

  const progressPct = (() => {
    if (!activeJob) return 0;
    if (activeJob.status === 'completed') return 100;
    if (activeJob.memberCount && activeJob.memberCount > 0) {
      return Math.min(100, Math.round((activeJob.extractedCount / activeJob.memberCount) * 100));
    }
    return isRunning ? 35 : 0;
  })();

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
          Extract Member IDs
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          استخراج معرفات الأعضاء المتاحة عبر Telegram MTProto وتصدير ملف CSV بعمود Id فقط.
        </p>
      </div>

      <form
        onSubmit={handleStartExtraction}
        className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label
              htmlFor="extract-account-select"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              حساب Telegram المستخدم
            </label>
            <select
              id="extract-account-select"
              value={effectiveAccountId}
              onChange={(e) => setSelectedAccountId(Number(e.target.value))}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {authorizedAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.maskedPhone} {a.displayName ? `(${a.displayName})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-8">
            <label
              htmlFor="extract-target-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              رابط القناة أو الجروب أو Username
            </label>
            <input
              id="extract-target-input"
              type="text"
              dir="ltr"
              required
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder="https://t.me/channel_username أو @username"
              className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={inspecting || isRunning}
            onClick={() => void handleInspect()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>{inspecting ? 'جاري الفحص...' : 'جلب معلومات القناة'}</span>
          </button>

          <button
            type="submit"
            disabled={starting || isRunning}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-800 hover:bg-blue-900 text-white disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>{starting ? 'جاري البدء...' : 'استخراج'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 p-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 text-sm"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Channel / Group Info Card */}
      {(previewInfo || activeJob) && (
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {previewInfo?.photoDataUrl ? (
                <img
                  src={previewInfo.photoDataUrl}
                  alt={previewInfo.title}
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500">
                  <Users className="w-6 h-6" aria-hidden="true" />
                </div>
              )}

              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {activeJob?.targetTitle || previewInfo?.title || activeJob?.targetInput}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {(activeJob?.targetUsername || previewInfo?.username) && (
                    <span className="font-mono" dir="ltr">
                      @{activeJob?.targetUsername || previewInfo?.username}
                    </span>
                  )}
                  {(activeJob?.memberCount ?? previewInfo?.membersCount) !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        الأعضاء المتاحون: {activeJob?.memberCount ?? previewInfo?.membersCount}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    حالة الوصول:{' '}
                    {activeJob?.accessStatus || previewInfo?.accessStatus || 'قيد الفحص'}
                  </span>
                </div>
              </div>
            </div>

            {activeJob && (
              <div className="text-left sm:text-right">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  المعرفات المستخرجة
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {activeJob.extractedCount}
                </div>
              </div>
            )}
          </div>

          {activeJob && (
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>
                  الحالة:{' '}
                  {activeJob.status === 'running'
                    ? 'جاري الاستخراج...'
                    : activeJob.status === 'completed'
                      ? 'اكتمل الاستخراج'
                      : activeJob.status === 'stopped'
                        ? 'متوقف'
                        : activeJob.status === 'paused_floodwait'
                          ? 'متوقف مؤقتًا (FloodWait)'
                          : activeJob.status === 'failed'
                            ? 'فشل'
                            : 'قيد الانتظار'}
                </span>
                <span className="font-mono tabular-nums">{progressPct}%</span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-800 dark:bg-blue-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {activeJob.errorMessage && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  {activeJob.errorMessage}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {isRunning && (
                  <button
                    type="button"
                    disabled={stopping}
                    onClick={() => void handleStop(activeJob.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>إيقاف</span>
                  </button>
                )}

                {activeJob.extractedCount > 0 && (
                  <a
                    href={`/api/jobs/extract/${activeJob.id}/csv`}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>تصدير CSV (عمود Id فقط)</span>
                  </a>
                )}

                {activeJob.status === 'completed' && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>
                      تم استخراج {activeJob.extractedCount} معرف بنجاح
                    </span>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
