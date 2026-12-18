// The only file that knows the WhatsApp provider: OpenWA
// (https://github.com/rmyndharis/OpenWA), a self-hosted, UNOFFICIAL gateway.
// To use another provider, change `request`.
const config = require('../config');
const { db, t } = require('../db');

// "relay" (online hosting): queue the message; a relay next to OpenWA sends it.
const isRelay = () => config.WHATSAPP_MODE === 'relay';

const isConfigured = () =>
  isRelay() ||
  Boolean(
    config.WHATSAPP_API_URL && config.WHATSAPP_API_TOKEN && config.WHATSAPP_SESSION_ID,
  );

function request({ to, message }) {
  const base = config.WHATSAPP_API_URL.replace(/\/+$/, '');
  const session = encodeURIComponent(config.WHATSAPP_SESSION_ID);
  return {
    url: `${base}/api/sessions/${session}/messages/send-text`,
    options: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': config.WHATSAPP_API_TOKEN,
      },
      body: JSON.stringify({
        // "+91 99..." becomes "9199...@c.us".
        chatId: `${to.replace(/\D/g, '')}@c.us`,
        text: message.slice(0, 4096),
      }),
      signal: AbortSignal.timeout(15_000),
    },
  };
}

/** In relay mode this queues; otherwise it sends through the gateway now. */
async function send(message) {
  if (isRelay()) {
    const now = new Date();
    await db.insert(t.outboxMessages).values({
      to: message.to,
      message: message.message,
      createdAt: now,
      nextTryAt: now,
    });
    return;
  }
  await deliver(message);
}

/** Throws if the gateway refuses, so reminders are retried. */
async function deliver(message) {
  if (!isConfigured()) {
    if (config.NODE_ENV !== 'test') {
      const subject = message.message.split('\n')[0];
      console.log(`[WhatsApp not sent: not configured] "${subject}"`);
    }
    return;
  }
  const { url, options } = request(message);
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`WhatsApp gateway replied ${response.status}`);
}

/** Whether the gateway's WhatsApp session can send right now. */
async function sessionReady() {
  const base = config.WHATSAPP_API_URL.replace(/\/+$/, '');
  const session = encodeURIComponent(config.WHATSAPP_SESSION_ID);
  try {
    const response = await fetch(`${base}/api/sessions/${session}`, {
      headers: { 'X-API-Key': config.WHATSAPP_API_TOKEN },
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok && (await response.json()).status === 'ready';
  } catch {
    return false;
  }
}

module.exports = { send, deliver, isConfigured, request, sessionReady };
