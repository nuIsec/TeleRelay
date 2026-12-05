import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, IBM_Plex_Sans_Arabic, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-arabic',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'TeleRelay — إدارة حسابات Telegram واستخراج المعرفات وإدارة القنوات',
  description:
    'منصة احترافية لإدارة حسابات Telegram، استخراج معرفات المستخدمين، وإدارة دعوات القنوات عبر MTProto بتشفير AES-256-GCM.',
  openGraph: {
    title: 'TeleRelay — إدارة حسابات Telegram واستخراج المعرفات وإدارة القنوات',
    description:
      'منصة احترافية لإدارة حسابات Telegram، استخراج معرفات المستخدمين، وإدارة دعوات القنوات عبر MTProto بتشفير AES-256-GCM.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TeleRelay — إدارة حسابات Telegram واستخراج المعرفات وإدارة القنوات',
    description:
      'منصة احترافية لإدارة حسابات Telegram، استخراج معرفات المستخدمين، وإدارة دعوات القنوات عبر MTProto بتشفير AES-256-GCM.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ar"
      dir="rtl"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${ibmPlexArabic.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 antialiased selection:bg-blue-700 selection:text-white"
      >
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
