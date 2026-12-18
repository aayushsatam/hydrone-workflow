import { Suspense } from 'react';
import { AuthPage } from '@/components/auth/auth-page';
import { BrandLoader } from '@/components/brand/loader';

export const metadata = { title: 'Sign in · Hydrone Workflow' };

// Choose Admin or Employee and sign in with your Hydrone Project Tracker account.
export default function Home() {
  return (
    <Suspense fallback={<BrandLoader message="Getting things ready" />}>
      <AuthPage />
    </Suspense>
  );
}
