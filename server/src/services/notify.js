// Sends one message to a person by email and, if they opted in, WhatsApp.
const { eq } = require('drizzle-orm');
const { db, t } = require('../db');
const users = require('./users');
const mailer = require('./mailer');
const whatsapp = require('./whatsapp');

/** True if this call took the key; false if it was already taken. */
async function claimKey(key) {
  const rows = await db
    .insert(t.reminderLogs)
    .values({ key })
    .onConflictDoNothing()
    .returning({ id: t.reminderLogs.id });
  return rows.length > 0;
}

const releaseKey = (key) => db.delete(t.reminderLogs).where(eq(t.reminderLogs.key, key));

function channelsFor(user, subject, text) {
  const channels = [['email', () => mailer.send({ to: user.email, subject, text })]];
  if (user.whatsappOptIn && user.phone) {
    channels.push([
      'whatsapp',
      () => whatsapp.send({ to: user.phone, message: `${subject}\n${text}` }),
    ]);
  }
  return channels;
}

/**
 * With `onceKey`, each channel sends at most once per key, even if a job runs
 * again. A failed channel is released so only it is retried. Never throws.
 */
async function notify(userId, subject, text, { onceKey } = {}) {
  let sent = 0;
  try {
    const user = await users.findById(userId);
    if (!user) return 0;
    for (const [channel, deliver] of channelsFor(user, subject, text)) {
      const key = onceKey && `${onceKey}:${userId}:${channel}`;
      if (key) {
        if (!(await claimKey(key))) continue;
      }
      try {
        await deliver();
        sent += 1;
      } catch (err) {
        if (key) await releaseKey(key);
        console.error(`${channel} message failed:`, err.message);
      }
    }
  } catch (err) {
    console.error('Notification failed:', err.message);
  }
  return sent;
}

module.exports = { notify, claimKey, releaseKey };
