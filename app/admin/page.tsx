import React from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUserFromCookies } from '@/services/auth.service';
import { AdminDashboard } from '@/components/admin/AdminDashboard';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const user = await getCurrentUserFromCookies();
  if (!user || user.sessionRole !== 'admin' || user.role !== 'admin') {
    redirect('/login-admin');
  }

  return <AdminDashboard adminEmail={user.email} />;
}
