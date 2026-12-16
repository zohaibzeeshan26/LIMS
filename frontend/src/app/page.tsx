'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { isPortalLandingRole } from '@/lib/roleRouting';
import { PortalHubView } from '@/components/portal/PortalHubView';

export default function WelcomePortalPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const shouldRedirectToPortal = !isLoading && !!user && isPortalLandingRole(user.role);

  useEffect(() => {
    if (shouldRedirectToPortal) {
      router.replace('/portal');
    }
  }, [shouldRedirectToPortal, router]);

  if (isLoading || !user || shouldRedirectToPortal) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="h-6 w-6 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  return <PortalHubView />;
}
