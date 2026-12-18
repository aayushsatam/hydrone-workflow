// Sign-in uses the SAME accounts as the Hydrone Project Tracker (one users table).
// There is no sign-up here: people are added in the tracker.
const { Router } = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const config = require('../config');
const { and, eq, sql } = require('drizzle-orm');
const { db, t } = require('../db');
const users = require('../services/users');
const {
  portalOf,
  cookieName,
  assertFitsPortal,
  requireAuth,
} = require('../middleware/auth');
const { HttpError, parse } = require('../services/http');

const router = Router();

const password = z.string().min(8).max(72);
const email = z.email().transform((v) => v.toLowerCase());
const loginSchema = z.strictObject({ email, password: z.string().min(1).max(72) });

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: config.NODE_ENV === 'production',
  path: '/',
});

function startSession(res, user, portal) {
  const token = jwt.sign(
    { sub: String(user.id), v: user.sessionVersion },
    config.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: config.JWT_EXPIRES_IN },
  );
  res.cookie(cookieName(portal), token, {
    ...cookieOptions(),
    maxAge: 7 * 24 * 3600 * 1000,
  });
}

router.post('/login', async (req, res) => {
  const input = parse(loginSchema, req.body);
  const user = await users.findWithHashByEmail(input.email);
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new HttpError(401, 'Wrong email or password');
  }
  assertFitsPortal(user, portalOf(req));
  startSession(res, user, portalOf(req));
  res.json({ user: users.toPublic(user) });
});

router.post('/logout', (req, res) => {
  res.clearCookie(cookieName(portalOf(req)), cookieOptions());
  res.status(204).end();
});

const changeSchema = z.strictObject({ current: z.string().min(1).max(72), password });

// Needed for people who signed in with a temporary password.
router.post('/password', requireAuth, async (req, res) => {
  const input = parse(changeSchema, req.body);
  const { passwordHash } = await users.findWithHashById(req.user.id);
  if (!(await bcrypt.compare(input.current, passwordHash))) {
    throw new HttpError(400, 'The current password is wrong');
  }
  if (input.password === input.current) {
    throw new HttpError(400, 'Choose a different password');
  }
  const [user] = await db
    .update(t.users)
    .set({
      passwordHash: await bcrypt.hash(input.password, 12),
      mustChangePassword: false,
      sessionVersion: sql`${t.users.sessionVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(t.users.id, req.user.id), eq(t.users.passwordHash, passwordHash)))
    .returning();
  if (!user) throw new HttpError(409, 'The password just changed. Sign in again.');
  startSession(res, user, portalOf(req));
  res.json({ user: users.toPublic(user) });
});

router.get('/me', requireAuth, (req, res) =>
  res.json({ user: users.toPublic(req.user) }),
);

module.exports = router;
