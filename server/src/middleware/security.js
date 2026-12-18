const { rateLimit } = require('express-rate-limit');
const config = require('../config');
const { HttpError } = require('../services/http');

/** Rejects keys that could pollute prototypes or smuggle in odd object shapes. */
function hasUnsafeKey(value, depth = 0) {
  if (!value || typeof value !== 'object') return false;
  if (depth > 10) return true;
  return Object.entries(value).some(
    ([key, child]) =>
      key.startsWith('$') ||
      key.includes('.') ||
      ['__proto__', 'constructor', 'prototype'].includes(key) ||
      hasUnsafeKey(child, depth + 1),
  );
}

function sanitizeInput(req, res, next) {
  if (hasUnsafeKey(req.body) || hasUnsafeKey(req.query)) {
    throw new HttpError(400, 'Input contains a forbidden key');
  }
  next();
}

/** CSRF defence in addition to the SameSite=Strict cookie. */
function checkOrigin(req, res, next) {
  const { origin } = req.headers;
  const safe = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (!safe && origin && origin !== config.CLIENT_ORIGIN) {
    throw new HttpError(403, 'Cross-origin request refused');
  }
  next();
}

const limiter = (limit) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests; try again later' },
  });

module.exports = { sanitizeInput, checkOrigin, limiter };
