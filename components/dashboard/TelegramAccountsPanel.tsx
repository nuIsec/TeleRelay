'use client';

import React, { useState } from 'react';
import {
  Plus,
  Smartphone,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Trash2,
  KeyRound,
  AlertCircle,
  X,
} from 'lucide-react';
import type { PublicTelegramAccount } from '@/services/telegram-account.service';

interface TelegramAccountsPanelProps {
  accounts: PublicTelegramAccount[];
  onAccountsChanged: () => Promise<void>;
}

type AuthStep = 'phone' | 'code' | 'password';

export function TelegramAccountsPanel({
  accounts,
  onAccountsChanged,
}: TelegramAccountsPanelProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [step, setStep] = useState<AuthStep>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password2fa, setPassword2fa] = useState('');
  const [flowToken, setFlowToken] = useState<string | null>(null);
  const [maskedTargetPhone, setMaskedTargetPhone] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [actionBusyId, setActionBusyId] = useState<number | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);

  const resetModal = () => {
    setModalOpen(false);
    setStep('phone');
    setPhone('');
    setCode('');
    setPassword2fa('');
    setFlowToken(null);
    setMaskedTargetPhone(null);
    setError(null);
  };

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/telegram/accounts/send-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ phone: phone.trim() }),
      });
      const data = (await res.json()) as {
        flowToken?: string;
        maskedPhone?: string;
        error?: string;
      };
      if (!res.ok || !data.flowToken) {
        setError(data.error || 'تعذر إرسال كود التحقق.');
        return;
      }
      setFlowToken(data.flowToken);
      setMaskedTargetPhone(data.maskedPhone || phone);
      setStep('code');
    } catch {
      setError('حدث خطأ أثناء الاتصال بالخادم.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flowToken) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/telegram/accounts/verify-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ flowToken, code: code.trim() }),
      });
      const data = (await res.json()) as {
        status?: 'authorized' | 'password_required';
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'كود التحقق غير صحيح.');
        return;
      }
      if (data.status === 'password_required') {
        setStep('password');
        return;
      }
      await onAccountsChanged();
      resetModal();
    } catch {
      setError('حدث خطأ أثناء التحقق من الكود.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flowToken) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/telegram/accounts/verify-2fa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ flowToken, password: password2fa }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'كلمة مرور التحقق بخطوتين غير صحيحة.');
        return;
      }
      await onAccountsChanged();
      resetModal();
    } catch {
      setError('حدث خطأ أثناء التحقق من كلمة المرور.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivate = async (accountId: number) => {
    setPanelError(null);
    setActionBusyId(accountId);
    try {
      const res = await fetch(`/api/telegram/accounts/${accountId}/activate`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setPanelError(d.error || 'تعذر اختيار الحساب.');
      } else {
        await onAccountsChanged();
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRefresh = async (accountId: number) => {
    setPanelError(null);
    setActionBusyId(accountId);
    try {
      const res = await fetch(`/api/telegram/accounts/${accountId}/refresh`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setPanelError(d.error || 'تعذر فحص حالة الاتصال.');
      } else {
        await onAccountsChanged();
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteId) return;
    setPanelError(null);
    setActionBusyId(confirmDeleteId);
    try {
      const res = await fetch(`/api/telegram/accounts/${confirmDeleteId}?confirm=true`, {
        method: 'DELETE',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setPanelError(d.error || 'تعذر حذف الحساب.');
      } else {
        await onAccountsChanged();
        setConfirmDeleteId(null);
      }
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            إدارة حسابات Telegram
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            اربط حساب Telegram الخاص بك عبر MTProto الرسمي مع تشفير الجلسة بـ AES-256-GCM.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-blue-800 hover:bg-blue-900 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>إضافة حساب Telegram</span>
        </button>
      </div>

      {panelError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 text-sm"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{panelError}</span>
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-300">
            <Smartphone className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              لا توجد حسابات Telegram مرتبطة حتى الآن
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              اضغط على &quot;إضافة حساب Telegram&quot; لإدخال رقم الهاتف واستلام كود التحقق الرسمي.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-blue-800 hover:bg-blue-900 text-white transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إضافة حساب Telegram</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {accounts.map((acc) => {
            const isConnected = acc.connectionStatus === 'connected';
            return (
              <div
                key={acc.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-base font-semibold text-slate-900 dark:text-white" dir="ltr">
                      {acc.maskedPhone}
                    </span>
                    {acc.displayName && (
                      <span className="text-sm text-slate-600 dark:text-slate-300">
                        {acc.displayName}
                      </span>
                    )}
                    {acc.isActiveForOps && (
                      <span className="text-xs font-semibold text-blue-800 dark:text-blue-400">
                        · الحساب النشط للعمليات
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      {isConnected ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                      )}
                      <span>
                        حالة الاتصال:{' '}
                        {isConnected
                          ? 'متصل'
                          : acc.connectionStatus === 'reauth_required'
                            ? 'يتطلب إعادة مصادقة'
                            : 'غير متصل'}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      حالة المصادقة: {acc.authStatus === 'authorized' ? 'مصادق ومشفّر' : acc.authStatus}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {!acc.isActiveForOps && acc.authStatus === 'authorized' && (
                    <button
                      type="button"
                      disabled={actionBusyId === acc.id}
                      onClick={() => void handleActivate(acc.id)}
                      className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-800 hover:bg-blue-900 text-white transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      استخدام الحساب في العمليات
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={actionBusyId === acc.id}
                    onClick={() => void handleRefresh(acc.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>فحص الاتصال</span>
                  </button>

                  <button
                    type="button"
                    disabled={actionBusyId === acc.id}
                    onClick={() => setConfirmDeleteId(acc.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>حذف الحساب</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Telegram Account Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-tg-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-md p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-blue-800 dark:text-blue-400" aria-hidden="true" />
                <h2 id="add-tg-title" className="text-lg font-bold text-slate-900 dark:text-white">
                  إضافة حساب Telegram
                </h2>
              </div>
              <button
                type="button"
                aria-label="إغلاق نافذة إضافة الحساب"
                onClick={resetModal}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {step === 'phone' && (
              <form onSubmit={handleSendCode} className="space-y-4">
                <div>
                  <label
                    htmlFor="tg-phone-input"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    رقم الهاتف مع مفتاح الدولة
                  </label>
                  <input
                    id="tg-phone-input"
                    type="tel"
                    dir="ltr"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+201012345678"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    سيتم إرسال طلب تسجيل دخول رسمي عبر Telegram MTProto واستقبال الكود في تطبيق Telegram.
                  </p>
                </div>

                {error && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={resetModal}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-800 hover:bg-blue-900 text-white disabled:opacity-50"
                  >
                    {submitting ? 'جاري الإرسال...' : 'إرسال كود التحقق'}
                  </button>
                </div>
              </form>
            )}

            {step === 'code' && (
              <form onSubmit={handleVerifyCode} className="space-y-4">
                <div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mb-3">
                    تم إرسال كود التحقق إلى <span className="font-mono" dir="ltr">{maskedTargetPhone}</span>.
                  </p>
                  <label
                    htmlFor="tg-otp-input"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    كود التحقق
                  </label>
                  <input
                    id="tg-otp-input"
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="12345"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setStep('phone')}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700"
                  >
                    رجوع
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-800 hover:bg-blue-900 text-white disabled:opacity-50"
                  >
                    {submitting ? 'جاري التحقق...' : 'تأكيد الكود'}
                  </button>
                </div>
              </form>
            )}

            {step === 'password' && (
              <form onSubmit={handleVerify2fa} className="space-y-4">
                <div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mb-3">
                    هذا الحساب محمي بالتحقق بخطوتين (2FA). أدخل كلمة المرور السحابية لإتمام الربط.
                  </p>
                  <label
                    htmlFor="tg-2fa-input"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    كلمة مرور التحقق بخطوتين (2FA)
                  </label>
                  <input
                    id="tg-2fa-input"
                    type="password"
                    required
                    value={password2fa}
                    onChange={(e) => setPassword2fa(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={resetModal}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-800 hover:bg-blue-900 text-white disabled:opacity-50"
                  >
                    {submitting ? 'جاري المصادقة...' : 'تحقق وحفظ الجلسة'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDeleteId !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-del-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl space-y-4">
            <h3 id="confirm-del-title" className="text-base font-bold text-slate-900 dark:text-white">
              تأكيد حذف حساب Telegram
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              هل أنت متأكد من فصل الحساب وحذف جلسته المشفرة نهائيًا من قاعدة البيانات؟
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={actionBusyId === confirmDeleteId}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
              >
                {actionBusyId === confirmDeleteId ? 'جاري الحذف...' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
