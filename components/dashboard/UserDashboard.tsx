'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Smartphone,
  FileSpreadsheet,
  UserPlus,
  LogOut,
  AlertTriangle,
  Menu,
  X,
} from 'lucide-react';
import type { PublicTelegramAccount } from '@/services/telegram-account.service';
import type { ExtractionJobDTO } from '@/services/extraction.service';
import type { InvitationJobDTO, InvitationResultDTO } from '@/services/invitation.service';
import { TelegramAccountsPanel } from './TelegramAccountsPanel';
import { ExtractIdsPanel } from './ExtractIdsPanel';
import { AddMembersPanel } from './AddMembersPanel';

type DashboardTab = 'accounts' | 'extract' | 'invite';

interface UserDashboardProps {
  user: {
    id: number;
    email: string;
    name: string | null;
  };
  initialAccounts: PublicTelegramAccount[];
}

export function UserDashboard({ user, initialAccounts }: UserDashboardProps) {
  const router = useRouter();
  const [accounts, setAccounts] = useState<PublicTelegramAccount[]>(initialAccounts);
  const [activeTab, setActiveTab] = useState<DashboardTab>('accounts');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [latestSseExtract, setLatestSseExtract] = useState<ExtractionJobDTO | null>(null);
  const [latestSseInvite, setLatestSseInvite] = useState<{
    job: InvitationJobDTO;
    results?: InvitationResultDTO[];
  } | null>(null);

  const hasAuthorizedTelegram = accounts.some((a) => a.authStatus === 'authorized');

  const refreshAccounts = useCallback(async () => {
    const res = await fetch('/api/telegram/accounts', { cache: 'no-store' });
    if (res.status === 401) {
      router.replace('/');
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as { accounts: PublicTelegramAccount[] };
      setAccounts(data.accounts);
    }
  }, [router]);

  // Connect to authenticated SSE stream for live Extraction & Add Members progress
  useEffect(() => {
    const evtSource = new EventSource('/api/jobs/stream');

    evtSource.addEventListener('extraction:update', (event) => {
      try {
        const job = JSON.parse((event as MessageEvent).data) as ExtractionJobDTO;
        setLatestSseExtract(job);
      } catch {
        // Ignore malformed
      }
    });

    evtSource.addEventListener('invitation:update', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as {
          job: InvitationJobDTO;
          results?: InvitationResultDTO[];
        };
        setLatestSseInvite(payload);
      } catch {
        // Ignore malformed
      }
    });

    return () => {
      evtSource.close();
    };
  }, []);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    router.replace('/');
  };

  const selectTab = (tab: DashboardTab) => {
    if (tab !== 'accounts' && !hasAuthorizedTelegram) {
      return;
    }
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const navItems: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ReactNode;
    disabled: boolean;
  }> = [
    {
      id: 'accounts',
      label: 'إدارة حسابات Telegram',
      icon: <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />,
      disabled: false,
    },
    {
      id: 'extract',
      label: 'Extract Member IDs',
      icon: <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />,
      disabled: !hasAuthorizedTelegram,
    },
    {
      id: 'invite',
      label: 'Add Members',
      icon: <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />,
      disabled: !hasAuthorizedTelegram,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Header */}
      <header className="md:hidden flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <span className="font-bold text-lg">TeleRelay</span>
        <button
          type="button"
          aria-label={mobileMenuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Sidebar: STRICTLY 3 sections + Logout at bottom */}
      <aside
        className={`${
          mobileMenuOpen ? 'flex' : 'hidden'
        } md:flex flex-col justify-between w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4`}
      >
        <div className="space-y-6">
          <div className="hidden md:block px-2 pt-1 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="font-bold text-lg tracking-tight text-slate-900 dark:text-white">
              TeleRelay
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {user.name || user.email}
            </div>
          </div>

          <nav aria-label="أقسام لوحة التحكم" className="space-y-1.5">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => selectTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors text-right whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-800 text-white'
                      : item.disabled
                        ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Logout at bottom */}
        <div className="pt-4 mt-6 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 sm:p-8 max-w-5xl w-full mx-auto space-y-6">
        {!hasAuthorizedTelegram && (
          <div
            role="status"
            className="flex items-center gap-3 p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-sm font-medium"
          >
            <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>قم بربط حساب Telegram الخاص بك لتفعيل وظائف المنصة.</span>
          </div>
        )}

        {activeTab === 'accounts' && (
          <TelegramAccountsPanel
            accounts={accounts}
            onAccountsChanged={refreshAccounts}
          />
        )}

        {activeTab === 'extract' && hasAuthorizedTelegram && (
          <ExtractIdsPanel
            accounts={accounts}
            latestSseJob={latestSseExtract}
          />
        )}

        {activeTab === 'invite' && hasAuthorizedTelegram && (
          <AddMembersPanel
            accounts={accounts}
            latestSseInvite={latestSseInvite}
          />
        )}
      </main>
    </div>
  );
}
