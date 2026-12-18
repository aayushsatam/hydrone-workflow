'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';

// Signing in now happens on the first page. Old links and "signed out" redirects
// land here and are sent there, with the right section already chosen.
export default function LoginRedirect() {
  const { portal } = useParams();
  const router = useRouter();
  useEffect(() => {
    router.replace(`/?as=${portal}`);
  }, [portal, router]);
  return null;
}
