import React from 'react';
import { getCurrentUserFromCookies } from '@/services/auth.service';
import { LandingPage } from '@/components/LandingPage';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth_error?: string }>;
}) {
  const params = await searchParams;
  const user = await getCurrentUserFromCookies();

  return (
    <LandingPage
      authError={params.auth_error || null}
      isAuthenticated={Boolean(user)}
    />
  );
}
