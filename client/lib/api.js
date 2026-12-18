import { portalOf } from './portal';

const currentPortal = () => portalOf(window.location.pathname);

/** A download address that names this section. */
export const fileUrl = (path) =>
  typeof window === 'undefined' || !currentPortal()
    ? `/api${path}`
    : `/api${path}?portal=${currentPortal()}`;

// The user this tab is showing.
let screenUser = null;
export const setScreenUser = (id) => {
  screenUser = id;
};

// The API answers its own errors in JSON. A bare 5xx comes from the proxy: the
// server could not be reached, usually because it is restarting.
async function send(url, options) {
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(url, options);
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    const unreachable = res.status >= 500 && data === null;
    // Only reading is safe to repeat: a change may already have been saved.
    if (!unreachable || options.method !== 'GET' || attempt === 5) {
      return { res, data, unreachable };
    }
    await new Promise((done) => setTimeout(done, attempt * 1000));
  }
}

export async function api(path, { method = 'GET', body, portal } = {}) {
  const section = portal ?? currentPortal();
  const { res, data, unreachable } = await send(`/api${path}`, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(section && { 'X-Portal': section }),
      // Not for /auth: that is how the tab finds out who is signed in.
      ...(screenUser && !path.startsWith('/auth') && { 'X-Screen-User': screenUser }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    if (data?.details?.reason === 'user_changed')
      window.location.assign(section ? `/${section}` : '/');
    const fields = Object.entries(data?.details?.fieldErrors ?? {})
      .map(([key, messages]) => `${key}: ${messages.join(', ')}`)
      .join('; ');
    const error = new Error(
      [
        data?.error ??
          (unreachable
            ? 'Cannot reach the server. Reload to check if your change was saved.'
            : `Request failed (${res.status})`),
        fields,
      ]
        .filter(Boolean)
        .join(' — '),
    );
    error.status = res.status;
    throw error;
  }
  // Lets the sidebar refresh its counts after any change.
  if (method !== 'GET' && !path.endsWith('/messages')) {
    window.dispatchEvent(new Event('data-changed'));
  }
  return data;
}

/** Like api(), but a missing item is null instead of an error. */
export const apiOrNull = (path) =>
  api(path).catch((err) => {
    if (err.status === 404) return null;
    throw err;
  });
