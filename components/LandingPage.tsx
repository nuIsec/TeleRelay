'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import {
  ShieldCheck,
  Users,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Moon,
  Sun,
  ArrowLeft,
  AlertCircle,
  X,
  Mail,
  Eye,
  EyeOff,
  UserPlus,
  LogIn,
} from 'lucide-react';
import heroNetworkImg from '@/src/assets/images/hero_telerelay_network_1796479554721.jpg';
import { useTheme } from './ThemeProvider';

interface LandingPageProps {
  authNotice?: string | null;
  isAuthenticated?: boolean;
  oauthConfigured?: boolean;
  callbackUrl?: string;
}

type AuthMode = 'register' | 'login';

const AUTH_NOTICE_MESSAGES: Record<string, string> = {
  oauth_cancelled: 'تم إلغاء تسجيل الدخول عبر Google.',
  oauth_failed:
    'تعذر إتمام المصادقة عبر Google. تأكد من إعداد بيانات OAuth وقاعدة البيانات ثم حاول مجددًا.',
  oauth_not_configured:
    'لتفعيل تسجيل الدخول عبر Google، يرجى ضبط متغيرات البيئة (GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET و SESSION_SECRET و DATABASE_*) في إعدادات الخادم.',
  account_disabled: 'تم تعطيل هذا الحساب من قبل إدارة المنصة.',
};

export function LandingPage({
  authNotice = null,
  isAuthenticated = false,
  oauthConfigured = false,
  callbackUrl,
}: LandingPageProps) {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [activeNotice, setActiveNotice] = useState<string | null>(authNotice);

  const [authMode, setAuthMode] = useState<AuthMode>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('auth_error') || url.searchParams.has('auth_notice')) {
        url.searchParams.delete('auth_error');
        url.searchParams.delete('auth_notice');
        window.history.replaceState(null, '', url.pathname + url.hash);
      }
    }
  }, []);

  const primaryGoogleHref = '/api/auth/google';

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setActiveNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setFormError('يرجى إدخال البريد الإلكتروني.');
      return;
    }
    if (authMode === 'register' && password.length < 8) {
      setFormError('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل وتحتوي على حرف ورقم.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        authMode === 'register'
          ? { email: trimmedEmail, password, name: name.trim() || undefined }
          : { email: trimmedEmail, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFormError(data.error || 'تعذر إتمام العملية.');
        return;
      }

      router.push('/dashboard');
      router.refresh();
    } catch {
      setFormError('حدث خطأ في الاتصال بالخادم.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar: strictly 3 zones separated by gap-8 */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <Link
            href="/"
            className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            TeleRelay
          </Link>

          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              القدرات الأساسية
            </a>
            <a
              href="#workflow"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              آلية العمل
            </a>
            <a
              href="#security"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              الأمان والتشفير
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">الوضع الفاتح</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">الوضع الداكن</span>
                </>
              )}
            </button>

            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 dark:bg-blue-700 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                لوحة التحكم
              </Link>
            ) : (
              <a
                href="#auth-panel"
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 dark:bg-blue-700 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                ابدأ الآن
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {activeNotice && (
          <div className="max-w-7xl mx-auto px-6 pt-6">
            <div
              role="status"
              className="flex items-start justify-between gap-4 px-4 py-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100 text-sm"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p>{AUTH_NOTICE_MESSAGES[activeNotice] || 'تعذر تسجيل الدخول عبر Google.'}</p>
                  {activeNotice === 'oauth_not_configured' && callbackUrl && (
                    <p
                      className="text-xs text-amber-800 dark:text-amber-200/90 font-mono break-all"
                      dir="ltr"
                    >
                      Redirect URI: {callbackUrl}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="إغلاق التنبيه"
                onClick={() => setActiveNotice(null)}
                className="p-1 rounded hover:bg-amber-200/50 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-between gap-6"
            >
              <div className="space-y-4">
                <p className="text-sm font-medium text-blue-800 dark:text-blue-400">
                  إدارة عمليات Telegram عبر MTProto الرسمي
                </p>

                <h1
                  style={{ textWrap: 'balance' }}
                  className="text-3xl sm:text-4xl font-bold tracking-tight leading-[1.2] text-slate-900 dark:text-white"
                >
                  إدارة حسابات Telegram، استخراج المعرفات، وتنفيذ دعوات القنوات بدقة وأمان.
                </h1>

                <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-2xl">
                  منصة تشغيلية متكاملة تربط حسابات Telegram الخاصة بك عبر بروتوكول MTProto وتشفير
                  AES-256-GCM، لاستخراج معرفات المشاركين بملف CSV أحادي العمود وتنفيذ الدعوات
                  المباشرة المصرّح بها.
                </p>
              </div>

              {isAuthenticated ? (
                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-2.5 px-6 py-3 text-base font-semibold text-white bg-blue-800 hover:bg-blue-900 dark:bg-blue-700 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    <span>الانتقال إلى لوحة التحكم</span>
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>
              ) : (
                <div
                  id="auth-panel"
                  className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
                >
                  {/* Mode Switcher Tabs */}
                  <div
                    role="tablist"
                    aria-label="طريقة المصادقة"
                    className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authMode === 'register'}
                      onClick={() => {
                        setAuthMode('register');
                        setFormError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        authMode === 'register'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>إنشاء حساب</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authMode === 'login'}
                      onClick={() => {
                        setAuthMode('login');
                        setFormError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        authMode === 'login'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>تسجيل الدخول</span>
                    </button>
                  </div>

                  <form onSubmit={handleAuthSubmit} className="space-y-3">
                    {authMode === 'register' && (
                      <div>
                        <label
                          htmlFor="auth-name-input"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                          الاسم (اختياري)
                        </label>
                        <input
                          id="auth-name-input"
                          type="text"
                          autoComplete="name"
                          maxLength={120}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="الاسم الكامل"
                          className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="auth-email-input"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        البريد الإلكتروني
                      </label>
                      <div className="relative">
                        <Mail
                          className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-email-input"
                          type="email"
                          required
                          autoComplete="email"
                          dir="ltr"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="w-full pr-9 pl-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="auth-password-input"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        كلمة المرور
                      </label>
                      <div className="relative">
                        <input
                          id="auth-password-input"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={authMode === 'register' ? 8 : 1}
                          maxLength={128}
                          autoComplete={
                            authMode === 'register' ? 'new-password' : 'current-password'
                          }
                          dir="ltr"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            authMode === 'register' ? 'كلمة مرور قوية (8+ أحرف ورقم)' : '••••••••'
                          }
                          className="w-full pl-10 pr-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {formError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 p-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 text-xs"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{formError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 dark:bg-blue-700 dark:hover:bg-blue-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      <span>
                        {submitting
                          ? 'جاري المعالجة...'
                          : authMode === 'register'
                            ? 'إنشاء حساب بالبريد الإلكتروني'
                            : 'تسجيل الدخول بالبريد الإلكتروني'}
                      </span>
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </form>

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="shrink mx-3 text-xs text-slate-500 dark:text-slate-400">
                      أو عبر Google
                    </span>
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  {oauthConfigured ? (
                    <a
                      href={primaryGoogleHref}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <span>المتابعة باستخدام Google</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveNotice('oauth_not_configured')}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <span>المتابعة باستخدام Google</span>
                    </button>
                  )}
                </div>
              )}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex"
            >
              <div className="relative w-full aspect-video lg:aspect-auto lg:min-h-[440px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
                {!heroImgFailed ? (
                  <Image
                    src={heroNetworkImg}
                    alt="بنية TeleRelay لإدارة اتصالات Telegram المشفرة عبر MTProto"
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    priority
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 text-slate-200">
                    <ShieldCheck className="w-12 h-12 text-blue-400 mb-3" aria-hidden="true" />
                    <p className="text-lg font-semibold">TeleRelay MTProto Hub</p>
                    <p className="text-sm text-slate-400 mt-1">
                      نقل مشفر للجلسات عبر AES-256-GCM وإدارة قنوات Telegram
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section
          id="capabilities"
          className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50"
        >
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                ثلاث وظائف تشغيلية مركّزة دون تعقيد
              </h2>
              <p className="mt-3 text-slate-600 dark:text-slate-300 leading-relaxed">
                تم تصميم لوحة المستخدم لتنفيذ العمليات الأساسية بكفاءة عالية عبر Telegram MTProto وقاعدة
                بيانات MySQL معزولة لكل مستخدم.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 p-6 sm:p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                <div className="flex items-center gap-3 text-blue-800 dark:text-blue-400 mb-4">
                  <KeyRound className="w-5 h-5" aria-hidden="true" />
                  <span className="text-sm font-semibold">01. إدارة حسابات Telegram</span>
                </div>
                <h3 className="text-xl font-semibold text-slate-900 dark:text-white mb-2">
                  مصادقة رسمية بكود التحقق و 2FA وتشفير AES-256-GCM
                </h3>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  ربط رقم الهاتف مباشرة عبر MTProto مع دعم التحقق بخطوتين وحفظ الجلسة مشفرة داخل MySQL
                  باستخدام مفتاح بيئة منفصل دون أي إدخال يدوي لـ StringSession.
                </p>
              </div>

              <div className="lg:col-span-6 p-6 sm:p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                <div className="flex items-center gap-3 text-blue-800 dark:text-blue-400 mb-4">
                  <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
                  <span className="text-sm font-semibold">02. Extract Member IDs</span>
                </div>
                <h3 className="text-xl font-semibold text-slate-900 dark:text-white mb-2">
                  استخراج تدريجي وتصدير CSV بعمود Id فقط
                </h3>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  فحص القناة أو الجروب وجلب المشاركين على دفعات مع منع التكرار، ومتابعة التقدم لحظيًا عبر
                  SSE، وإمكانية الإيقاف الآمن وتنزيل ملف <span className="font-mono">telegram-ids.csv</span>{' '}
                  بعمود واحد فقط.
                </p>
              </div>

              <div className="lg:col-span-12 p-6 sm:p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                  <div className="max-w-3xl">
                    <div className="flex items-center gap-3 text-blue-800 dark:text-blue-400 mb-3">
                      <Users className="w-5 h-5" aria-hidden="true" />
                      <span className="text-sm font-semibold">03. Add Members</span>
                    </div>
                    <h3 className="text-xl font-semibold text-slate-900 dark:text-white mb-2">
                      دعوات مباشرة محكومة بالصلاحيات والفاصل الزمني واحترام الخصوصية
                    </h3>
                    <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                      التحقق من صلاحيات الحساب داخل القناة المستهدفة، قراءة والتحقق من ملف CSV، ضبط
                      الفاصل الزمني من ثانيتين فأكثر عبر شريط تحكم أفقي، وتسجيل نتيجة كل معرف بدقة مع
                      التوقف التلقائي عند FloodWait دون إرسال رسائل خاصة.
                    </p>
                  </div>
                  <div className="shrink-0 text-sm text-slate-500 dark:text-slate-400 font-mono tabular-nums space-y-1">
                    <div>Min Interval: 2s+</div>
                    <div>CSV Schema: Id only</div>
                    <div>DM Spam: Disabled</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow & Security */}
        <section id="workflow" className="border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-6">
                  خطوات التشغيل المعتمدة
                </h2>
                <ol className="space-y-5 text-slate-600 dark:text-slate-300 text-sm sm:text-base">
                  <li className="pb-5 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-semibold text-slate-900 dark:text-white block mb-1">
                      1. إنشاء حساب عبر البريد الإلكتروني أو Google OAuth 2.0
                    </span>
                    يتم إنشاء حساب معزول لك في قاعدة البيانات مع التحقق الكامل على الخادم قبل الوصول إلى
                    لوحة التحكم.
                  </li>
                  <li className="pb-5 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-semibold text-slate-900 dark:text-white block mb-1">
                      2. ربط حساب Telegram الخاص بك
                    </span>
                    إدخال رقم الهاتف واستلام كود التحقق الرسمي من Telegram وإتمام 2FA عند الحاجة لتفعيل
                    وظائف المنصة.
                  </li>
                  <li>
                    <span className="font-semibold text-slate-900 dark:text-white block mb-1">
                      3. تنفيذ الاستخراج أو إضافة الأعضاء
                    </span>
                    تشغيل المهام في الخلفية عبر طابور MySQL آمن مع تحديثات حية وإمكانية الإيقاف الفوري في
                    أي لحظة.
                  </li>
                </ol>
              </div>

              <div
                id="security"
                className="p-6 sm:p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-6"
              >
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5 text-blue-800 dark:text-blue-400">
                    <Lock className="w-5 h-5" aria-hidden="true" />
                    <span className="text-sm font-semibold">حماية الجلسات والبيانات</span>
                  </div>
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                    معمارية مصممة لمنع تسريب الجلسات والبيانات
                  </h2>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                    تُشفّر كل جلسة Telegram وبيانات Access Hash داخليًا بخوارزمية AES-256-GCM مع IV
                    عشوائي ووسم مصادقة، وتُحفظ كلمات المرور بتجزئة scrypt، ولا تغادر الأسرار الخادم
                    مطلقًا.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  <div>AES-256-GCM + scrypt Auth</div>
                  <div>HttpOnly + SameSite Cookies</div>
                  <div>MySQL Prepared Statements</div>
                  <div>CSRF &amp; Rate Limiting Guards</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          <span>TeleRelay — منصة إدارة حسابات Telegram واستخراج المعرفات</span>
          <span>بروتوكول MTProto الرسمي · تشفير AES-256-GCM</span>
        </div>
      </footer>
    </div>
  );
}
