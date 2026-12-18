'use client';

import { useMemo } from 'react';
import NextLink from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { portalOf, withPortal } from '@/lib/portal';

/** Like next/link, but stays inside the admin or employee section. */
export default function Link({ href, ...props }) {
  const portal = portalOf(usePathname());
  return <NextLink href={withPortal(portal, href)} {...props} />;
}

export function usePortalRouter() {
  const router = useRouter();
  const portal = portalOf(usePathname());
  return useMemo(
    () => ({
      push: (href, options) => router.push(withPortal(portal, href), options),
      replace: (href, options) => router.replace(withPortal(portal, href), options),
    }),
    [router, portal],
  );
}
