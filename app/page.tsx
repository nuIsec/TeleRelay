import React from 'react';
import { getCurrentUserFromCookies } from '@/services/auth.service';
import { getAppUrl, getSubsystemConfigStatus } from '@/lib/env';
import { LandingPage } from '@/components/LandingPage';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth_notice?: string; auth_error?: string }>;
}) {
  const params = await searchParams;
  const user = await getCurrentUserFromCookies();
  const status = getSubsystemConfigStatus();
  const hasSessionSecret = Boolean(
    process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
  );
  const oauthConfigured = status.googleOAuth.configured && hasSessionSecret;
  const callbackUrl =
    process.env.GOOGLE_CALLBACK_URL?.trim() || `${getAppUrl()}/api/auth/google/callback`;

  return (
    <LandingPage
      authNotice={params.auth_notice || params.auth_error || null}
      isAuthenticated={Boolean(user)}
      oauthConfigured={oauthConfigured}
      callbackUrl={callbackUrl}
    />
  );
}
