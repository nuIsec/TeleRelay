import React from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUserFromCookies } from '@/services/auth.service';
import { AdminLoginClient } from '@/components/admin/AdminLoginClient';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await getCurrentUserFromCookies();
  if (user && user.sessionRole === 'admin' && user.role === 'admin') {
    redirect('/admin');
  }

  const params = await searchParams;
  return <AdminLoginClient initialStatus={params.status || null} />;
}
