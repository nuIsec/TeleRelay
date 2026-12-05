'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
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
} from 'lucide-react';
import heroNetworkImg from '@/src/assets/images/hero_telerelay_network_1796479554721.jpg';
import { useTheme } from './ThemeProvider';

interface LandingPageProps {
  authError?: string | null;
  isAuthenticated?: boolean;
}

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  oauth_cancelled: 'تم إلغاء تسجيل الدخول عبر Google.',
  oauth_failed: 'تعذر إتمام المصادقة عبر Google. تأكد من إعداد بيانات OAuth ثم حاول مجددًا.',
  oauth_not_configured: 'إعدادات Google OAuth غير مكتملة على الخادم حاليًا.',
  account_disabled: 'تم تعطيل هذا الحساب من قبل إدارة المنصة.',
};

export function LandingPage({ authError, isAuthenticated }: LandingPageProps) {
  const { theme, toggleTheme } = useTheme();
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const primaryHref = isAuthenticated ? '/dashboard' : '/api/auth/google';
  const primaryLabel = isAuthenticated
    ? 'الانتقال إلى لوحة التحكم'
    : 'تسجيل الدخول باستخدام Google';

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

          <div className="shrink-0">
            <a
              href={primaryHref}
              className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 dark:bg-blue-700 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              {primaryLabel}
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {authError && (
          <div className="max-w-7xl mx-auto px-6 pt-6">
            <div
              role="alert"
              className="flex items-center gap-3 px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-sm"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{AUTH_ERROR_MESSAGES[authError] || 'تعذر تسجيل الدخول.'}</span>
            </div>
          </div>
        )}

        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-between gap-8"
            >
              <div className="space-y-6">
                <p className="text-sm font-medium text-blue-800 dark:text-blue-400">
                  إدارة عمليات Telegram عبر MTProto الرسمي
                </p>

                <h1
                  style={{ textWrap: 'balance' }}
                  className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.2] text-slate-900 dark:text-white"
                >
                  إدارة حسابات Telegram، استخراج المعرفات، وتنفيذ دعوات القنوات بدقة وأمان.
                </h1>

                <p className="text-base sm:text-lg leading-relaxed text-slate-600 dark:text-slate-300 max-w-2xl">
                  منصة تشغيلية متكاملة تربط حسابات Telegram الخاصة بك عبر بروتوكول MTProto وتشفير
                  AES-256-GCM، لاستخراج معرفات المشاركين بملف CSV أحادي العمود وتنفيذ الدعوات
                  المباشرة المصرّح بها مع الالتزام الكامل بقيود Telegram وإعدادات الخصوصية.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <a
                  href={primaryHref}
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-base font-semibold text-white bg-blue-800 hover:bg-blue-900 dark:bg-blue-700 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  <span>{primaryLabel}</span>
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                </a>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-4 h-4" aria-hidden="true" />
                      <span>الوضع الفاتح</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-4 h-4" aria-hidden="true" />
                      <span>الوضع الداكن</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex"
            >
              <div className="relative w-full aspect-video lg:aspect-auto lg:min-h-[380px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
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
                      1. تسجيل الدخول الآمن عبر Google OAuth 2.0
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
                    عشوائي ووسم مصادقة، ولا تغادر الخادم مطلقًا إلى المتصفح أو ملفات السجلات أو ملفات
                    CSV المصدرة.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  <div>AES-256-GCM + Auth Tag</div>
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
