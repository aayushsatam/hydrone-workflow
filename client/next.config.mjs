import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
// Locally the API is a separate server. On Vercel it is the "server" service
// (see ../vercel.json), so nothing is rewritten there.
const apiUrl = process.env.API_URL || 'http://127.0.0.1:4100';

export default {
  devIndicators: false,
  turbopack: { root },
  outputFileTracingRoot: root,
  async rewrites() {
    if (process.env.VERCEL) return [];
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
  async redirects() {
    return [{ source: '/login', destination: '/', permanent: false }];
  },
};
