import React from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUserFromCookies } from '@/services/auth.service';
import { listUserTelegramAccounts } from '@/services/telegram-account.service';
import { UserDashboard } from '@/components/dashboard/UserDashboard';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await getCurrentUserFromCookies();
  if (!user) {
    redirect('/');
  }

  const accounts = await listUserTelegramAccounts(user.id);

  return (
    <UserDashboard
      user={{
        id: user.id,
        email: user.email,
        name: user.name,
      }}
      initialAccounts={accounts}
    />
  );
}
