import { PORTALS } from '@/lib/portal';

// Only /boss and /employee exist; any other first segment is "not found".
export const dynamicParams = false;
export const generateStaticParams = () =>
  Object.keys(PORTALS).map((portal) => ({ portal }));

export default function PortalLayout({ children }) {
  return children;
}
