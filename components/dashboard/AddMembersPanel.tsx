'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Upload,
  Play,
  Square,
  AlertCircle,
  CheckCircle2,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { PublicTelegramAccount } from '@/services/telegram-account.service';
import type {
  InvitationJobDTO,
  InvitationResultDTO,
  UploadedCsvDTO,
} from '@/services/invitation.service';
import type { InspectedChatInfo } from '@/services/telegram-mtproto.service';

interface AddMembersPanelProps {
  accounts: PublicTelegramAccount[];
  latestSseInvite: { job: InvitationJobDTO; results?: InvitationResultDTO[] } | null;
}

const OUTCOME_LABELS: Record<InvitationResultDTO['outcome'], string> = {
  invited: 'تمت الدعوة بنجاح',
  already_member: 'موجود بالفعل',
  privacy_restricted: 'رفضت Telegram الدعوة بسبب الخصوصية',
  invalid_user: 'المعرف غير صالح',
  entity_unavailable: 'بيانات الكيان غير متاحة',
  flood_wait: 'العملية متوقفة بسبب FloodWait',
  temp_error: 'خطأ مؤقت من Telegram',
};

export function AddMembersPanel({ accounts, latestSseInvite }: AddMembersPanelProps) {
  const authorizedAccounts = accounts.filter((a) => a.authStatus === 'authorized');
  const activeDefault =
    authorizedAccounts.find((a) => a.isActiveForOps)?.id ?? authorizedAccounts[0]?.id ?? 0;

  const [selectedAccountId, setSelectedAccountId] = useState<number>(activeDefault);
  const effectiveAccountId = selectedAccountId || activeDefault;
  const [targetInput, setTargetInput] = useState('');
  const [channelInfo, setChannelInfo] = useState<InspectedChatInfo | null>(null);
  const [verifyingChannel, setVerifyingChannel] = useState(false);

  const [csvFiles, setCsvFiles] = useState<UploadedCsvDTO[]>([]);
  const [selectedCsvId, setSelectedCsvId] = useState<number | null>(null);
  const effectiveCsvId = selectedCsvId ?? csvFiles[0]?.id ?? null;
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [csvSuccessMsg, setCsvSuccessMsg] = useState<string | null>(null);

  const [intervalSeconds, setIntervalSeconds] = useState<number>(5);
  const [fetchedJobs, setFetchedJobs] = useState<InvitationJobDTO[]>([]);
  const [fetchedResults, setFetchedResults] = useState<InvitationResultDTO[]>([]);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/csv/upload', { cache: 'no-store' }),
      fetch('/api/jobs/invite', { cache: 'no-store' }),
    ])
      .then(async ([csvRes, jobsRes]) => {
        if (!active) return;
        if (csvRes.ok) {
          const d = (await csvRes.json()) as { files: UploadedCsvDTO[] };
          if (active) setCsvFiles(d.files);
        }
        if (jobsRes.ok) {
          const j = (await jobsRes.json()) as { jobs: InvitationJobDTO[] };
          if (active) setFetchedJobs(j.jobs);
          if (j.jobs.length > 0) {
            const rRes = await fetch(`/api/jobs/invite/${j.jobs[0].id}/results`, {
              cache: 'no-store',
            });
            if (rRes.ok && active) {
              const rd = (await rRes.json()) as { results: InvitationResultDTO[] };
              if (active) setFetchedResults(rd.results);
            }
          }
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const jobs = useMemo(() => {
    if (!latestSseInvite) return fetchedJobs;
    const { job } = latestSseInvite;
    const idx = fetchedJobs.findIndex((item) => item.id === job.id);
    if (idx === -1) return [job, ...fetchedJobs];
    const next = [...fetchedJobs];
    next[idx] = job;
    return next;
  }, [fetchedJobs, latestSseInvite]);

  const results = useMemo(() => {
    if (latestSseInvite?.results && latestSseInvite.results.length > 0) {
      return latestSseInvite.results;
    }
    return fetchedResults;
  }, [fetchedResults, latestSseInvite]);

  const activeJob = jobs[0] || null;
  const isRunning = activeJob?.status === 'running' || activeJob?.status === 'pending';

  const handleVerifyChannel = async () => {
    setError(null);
    if (!targetInput.trim()) {
      setError('أدخل رابط القناة أو الجروب المستهدف أولًا.');
      return;
    }
    if (!effectiveAccountId) {
      setError('اختر حساب Telegram لتنفيذ العملية.');
      return;
    }
    setVerifyingChannel(true);
    try {
      const res = await fetch('/api/telegram/channel-info', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          target: targetInput.trim(),
          accountId: effectiveAccountId,
        }),
      });
      const data = (await res.json()) as { info?: InspectedChatInfo; error?: string };
      if (!res.ok || !data.info) {
        setError(data.error || 'تعذر التحقق من القناة المستهدفة.');
        setChannelInfo(null);
      } else {
        setChannelInfo(data.info);
      }
    } catch {
      setError('حدث خطأ أثناء التحقق من القناة.');
    } finally {
      setVerifyingChannel(false);
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCsvSuccessMsg(null);
    setUploadingCsv(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/csv/upload', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        body: formData,
      });
      const data = (await res.json()) as { file?: UploadedCsvDTO; error?: string };
      if (!res.ok || !data.file) {
        setError(data.error || 'ملف CSV غير مطابق للتنسيق المطلوب.');
      } else {
        setCsvFiles((prev) => [data.file!, ...prev]);
        setSelectedCsvId(data.file.id);
        const dupMsg =
          data.file.duplicateCountRemoved && data.file.duplicateCountRemoved > 0
            ? ` (تمت إزالة ${data.file.duplicateCountRemoved} معرفًا مكررًا)`
            : '';
        setCsvSuccessMsg(`تم قبول الملف: ${data.file.rowCount} معرف صالح${dupMsg}.`);
      }
    } catch {
      setError('تعذر رفع ملف CSV.');
    } finally {
      setUploadingCsv(false);
      e.target.value = '';
    }
  };

  const canStart =
    Boolean(channelInfo?.isMember && channelInfo?.canInviteUsers) &&
    Boolean(effectiveAccountId) &&
    Boolean(effectiveCsvId) &&
    !isRunning;

  const handleStart = async () => {
    if (!canStart || !effectiveCsvId) return;
    setError(null);
    setStarting(true);
    try {
      const res = await fetch('/api/jobs/invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          telegramAccountId: effectiveAccountId,
          csvFileId: effectiveCsvId,
          target: targetInput.trim(),
          intervalSeconds,
        }),
      });
      const data = (await res.json()) as { job?: InvitationJobDTO; error?: string };
      if (!res.ok || !data.job) {
        setError(data.error || 'تعذر بدء عملية إضافة الأعضاء.');
      } else {
        setFetchedJobs((prev) => [data.job!, ...prev]);
        setFetchedResults([]);
      }
    } catch {
      setError('حدث خطأ أثناء بدء العملية.');
    } finally {
      setStarting(false);
    }
  };

  const handleStop = async (jobId: number) => {
    setStopping(true);
    try {
      const res = await fetch(`/api/jobs/invite/${jobId}/stop`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (res.ok) {
        const data = (await res.json()) as { job: InvitationJobDTO };
        setFetchedJobs((prev) => prev.map((j) => (j.id === jobId ? data.job : j)));
      }
    } finally {
      setStopping(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
          Add Members
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          دعوة الأعضاء المصرح بإضافتهم إلى القناة أو الجروب المستهدف عبر MTProto دون إرسال رسائل
          خاصة تلقائية.
        </p>
      </div>

      {/* Step 1 & 2: Account & Target Channel */}
      <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label
              htmlFor="invite-account-select"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              اختر حساب Telegram للتنفيذ
            </label>
            <select
              id="invite-account-select"
              value={effectiveAccountId}
              onChange={(e) => {
                setSelectedAccountId(Number(e.target.value));
                setChannelInfo(null);
              }}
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
              htmlFor="invite-target-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              رابط القناة أو الجروب المستهدف
            </label>
            <div className="flex gap-2.5">
              <input
                id="invite-target-input"
                type="text"
                dir="ltr"
                value={targetInput}
                onChange={(e) => {
                  setTargetInput(e.target.value);
                  setChannelInfo(null);
                }}
                placeholder="https://t.me/target_channel"
                className="flex-1 px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
              <button
                type="button"
                disabled={verifyingChannel || isRunning}
                onClick={() => void handleVerifyChannel()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>{verifyingChannel ? 'جاري التحقق...' : 'تحقق من القناة'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Channel Verification Card */}
        {channelInfo && (
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {channelInfo.photoDataUrl ? (
                <img
                  src={channelInfo.photoDataUrl}
                  alt={channelInfo.title}
                  className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-11 h-11 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-slate-500">
                  <Users className="w-5 h-5" aria-hidden="true" />
                </div>
              )}
              <div>
                <div className="font-semibold text-sm text-slate-900 dark:text-white">
                  {channelInfo.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                  {channelInfo.username && (
                    <span className="font-mono" dir="ltr">
                      @{channelInfo.username}
                    </span>
                  )}
                  {channelInfo.membersCount !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">الأعضاء: {channelInfo.membersCount}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="text-xs font-semibold">
              {channelInfo.isMember && channelInfo.canInviteUsers ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>الحساب مؤهل ويملك صلاحية الدعوة</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                  <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                  <span>الحساب غير مؤهل أو لا يملك صلاحية إضافة الأعضاء</span>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Step 3: CSV Upload */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <label
                htmlFor="invite-csv-upload"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                اختيار ملف CSV (عمود Id فقط)
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                يُقبل فقط ملف .csv يحتوي على عمود واحد بعنوان Id وأرقام صحيحة.
              </p>
            </div>

            <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{uploadingCsv ? 'جاري التحقق...' : 'رفع ملف CSV'}</span>
              <input
                id="invite-csv-upload"
                type="file"
                accept=".csv,text/csv"
                disabled={uploadingCsv || isRunning}
                onChange={handleCsvUpload}
                className="sr-only"
              />
            </label>
          </div>

          {csvFiles.length > 0 && (
            <div>
              <select
                aria-label="اختر ملف CSV المحفوظ"
                value={effectiveCsvId ?? ''}
                onChange={(e) => setSelectedCsvId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {csvFiles.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.filename} — {f.rowCount} معرف
                  </option>
                ))}
              </select>
            </div>
          )}

          {csvSuccessMsg && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              {csvSuccessMsg}
            </p>
          )}
        </div>

        {/* Step 4: Horizontal Interval Slider (appears when channel, account, and CSV are chosen) */}
        {channelInfo && effectiveAccountId > 0 && effectiveCsvId && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <label
                htmlFor="invite-interval-slider"
                className="text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                الفاصل الزمني بين العمليات (ثانية)
              </label>
              <span className="text-sm font-bold font-mono tabular-nums text-blue-800 dark:text-blue-400">
                {intervalSeconds} ثانية
              </span>
            </div>

            <input
              id="invite-interval-slider"
              type="range"
              min={2}
              max={60}
              step={1}
              value={intervalSeconds}
              onChange={(e) => setIntervalSeconds(Math.max(2, Number(e.target.value)))}
              disabled={isRunning}
              className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-800"
            />
            <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>2s (الحد الأدنى)</span>
              <span>30s</span>
              <span>60s</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            disabled={!canStart || starting}
            onClick={() => void handleStart()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-800 hover:bg-blue-900 text-white disabled:opacity-40 cursor-pointer"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>Start</span>
          </button>

          {isRunning && activeJob && (
            <button
              type="button"
              disabled={stopping}
              onClick={() => void handleStop(activeJob.id)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 cursor-pointer"
            >
              <Square className="w-4 h-4" aria-hidden="true" />
              <span>Stop</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 p-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 text-sm"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Job Progress & Outcomes */}
      {activeJob && (
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                تقدم عملية الإضافة: {activeJob.targetTitle || activeJob.targetInput}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                الحالة: {activeJob.status} · الفاصل الزمني: {activeJob.intervalSeconds} ثانية
              </p>
            </div>
            <div className="font-mono text-sm font-semibold tabular-nums">
              {activeJob.processedCount} / {activeJob.totalCount}
            </div>
          </div>

          <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-800 dark:bg-blue-500 transition-all duration-300"
              style={{
                width: `${
                  activeJob.totalCount > 0
                    ? Math.min(100, Math.round((activeJob.processedCount / activeJob.totalCount) * 100))
                    : 0
                }%`,
              }}
            />
          </div>

          {activeJob.pauseReason && (
            <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-xs">
              {activeJob.pauseReason}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">تمت الدعوة</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {activeJob.invitedCount}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">موجود بالفعل</div>
              <div className="text-lg font-bold font-mono tabular-nums">
                {activeJob.alreadyMemberCount}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">الخصوصية</div>
              <div className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                {activeJob.privacyRestrictedCount}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">غير صالح</div>
              <div className="text-lg font-bold font-mono tabular-nums">
                {activeJob.invalidCount}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">بيانات غير متاحة</div>
              <div className="text-lg font-bold font-mono tabular-nums">
                {activeJob.unavailableCount}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">توقف / أخطاء</div>
              <div className="text-lg font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
                {activeJob.failedCount}
              </div>
            </div>
          </div>

          {results.length > 0 && (
            <div className="overflow-x-auto pt-2">
              <table className="w-full text-xs text-right">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-3 font-medium">User ID</th>
                    <th className="py-2 px-3 font-medium">النتيجة</th>
                    <th className="py-2 px-3 font-medium">التفاصيل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {results.slice(0, 30).map((r) => (
                    <tr key={r.telegramUserId}>
                      <td className="py-2 px-3 font-mono tabular-nums">{r.telegramUserId}</td>
                      <td className="py-2 px-3 font-medium">{OUTCOME_LABELS[r.outcome]}</td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                        {r.detailMessage}
                        {r.inviteLink && (
                          <span className="block font-mono text-[11px] text-blue-700 dark:text-blue-400 mt-0.5" dir="ltr">
                            {r.inviteLink}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
