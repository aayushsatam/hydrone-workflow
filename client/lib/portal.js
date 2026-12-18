// The app has two separate sections, /boss and /employee, each with its own
// sign-in. These helpers keep links inside the section you are in.
export const PORTALS = {
  boss: { name: 'Admin', help: 'Assign work, approve, review and manage people' },
  employee: { name: 'Employee', help: 'Estimate, sign and complete your work' },
};

const PREFIX = /^\/(boss|employee)(?=\/|\?|#|$)/;

export const portalOf = (path) => PREFIX.exec(path ?? '')?.[1] ?? null;

/** "/boss/work/1" becomes "/work/1". */
export const stripPortal = (path) => path.replace(PREFIX, '') || '/';

/** "/work/1" becomes "/boss/work/1" in the admin section. */
export function withPortal(portal, href) {
  if (!portal || !href.startsWith('/') || portalOf(href)) return href;
  return href === '/' ? `/${portal}` : `/${portal}${href}`;
}
