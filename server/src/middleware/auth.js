const jwt = require('jsonwebtoken');
const config = require('../config');
const { and, eq } = require('drizzle-orm');
const { db, t, first } = require('../db');
const users = require('../services/users');
const { HttpError, objectId } = require('../services/http');

const COOKIE = 'token';

// The web app has two separate sections. Each keeps its own sign-in cookie, so a
// boss and an employee can both be signed in within one browser.
const PORTALS = ['boss', 'employee'];
const BEFORE_NEW_PASSWORD = ['/api/auth/me', '/api/auth/password'];
const portalOf = (req) => {
  // Download links cannot send headers, so GET requests may use ?portal=.
  const value = req.get('x-portal') ?? (req.method === 'GET' && req.query?.portal);
  return PORTALS.includes(value) ? value : null;
};
const cookieName = (portal) => (portal ? `${COOKIE}_${portal}` : COOKIE);
const isBossAccount = (user) =>
  user.globalRole === 'admin' || Boolean(user.canAssignWork);

function assertFitsPortal(user, portal) {
  if (!portal || (portal === 'boss') === isBossAccount(user)) return;
  throw new HttpError(
    403,
    portal === 'boss'
      ? 'This is not a boss account. Use the Employee sign-in.'
      : 'This is a boss account. Use the Boss sign-in.',
    { reason: 'wrong_portal' },
  );
}

async function requireAuth(req, res, next) {
  const portal = portalOf(req);
  const token = req.cookies?.[cookieName(portal)];
  if (!token) throw new HttpError(401, 'Not signed in');
  let payload;
  try {
    payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Session is invalid or expired');
  }
  // Load fresh so role changes and deletions apply immediately.
  const user = await users.findById(payload.sub);
  if (!user) throw new HttpError(401, 'Not signed in');
  if ((payload.v ?? 0) !== (user.sessionVersion ?? 0)) {
    throw new HttpError(401, 'The password changed. Please sign in again.');
  }
  // The web app says which user its screen shows. Tabs share one cookie, so
  // after another sign-in an old tab must not read or act as the new user.
  const shown = req.get('x-screen-user');
  if (shown && shown !== String(user.id)) {
    throw new HttpError(409, 'Another account signed in. Reloading this page.', {
      reason: 'user_changed',
    });
  }
  assertFitsPortal(user, portal);
  // With a temporary password someone else also knows it, so only these work.
  const address = req.originalUrl.split('?')[0];
  if (user.mustChangePassword && !BEFORE_NEW_PASSWORD.includes(address)) {
    throw new HttpError(403, 'Choose your own password first.', {
      reason: 'change_password',
    });
  }
  req.user = user;
  next();
}

const requireGlobalRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) throw new HttpError(401, 'Not signed in');
    if (!roles.includes(req.user.globalRole)) throw new HttpError(403, 'Forbidden');
    next();
  };

/**
 * Requires membership of req.params.projectId with one of `roles`.
 * `adminCanView` lets a global admin through for read-only routes; admins never
 * gain write or signing rights this way.
 */
const requireProjectRole =
  (roles, { adminCanView = false } = {}) =>
  async (req, res, next) => {
    if (!req.user) throw new HttpError(401, 'Not signed in');
    const { projectId } = req.params;
    if (!objectId.safeParse(projectId).success) throw new HttpError(404, 'Not found');
    const membership = first(
      await db
        .select()
        .from(t.projectMembers)
        .where(
          and(
            eq(t.projectMembers.projectId, projectId),
            eq(t.projectMembers.userId, req.user.id),
          ),
        ),
    );
    const asAdmin = adminCanView && req.user.globalRole === 'admin';
    if (!asAdmin && !(membership && roles.includes(membership.projectRole))) {
      throw new HttpError(403, 'Forbidden');
    }
    req.membership = membership;
    next();
  };

module.exports = {
  COOKIE,
  portalOf,
  cookieName,
  assertFitsPortal,
  requireAuth,
  requireGlobalRole,
  requireProjectRole,
};
