import type { NextConfig } from 'next';

const apiUrl = process.env.API_URL ?? 'http://localhost:4000';
const isDev = process.env.NODE_ENV !== 'production';

// Every request goes to this origin (the API is proxied under /api), and next/font serves
// the font files itself, so 'self' covers nearly everything. Next's App Router writes
// inline bootstrap scripts, which need 'unsafe-inline' unless nonces are added in
// middleware. Dev mode also needs eval and a websocket for hot reload.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // Browsers ignore HSTS over plain http, but keep it out of dev so localhost is never pinned.
  ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The shared workspace package ships TypeScript sources.
  transpilePackages: ['@copilot/shared'],
  // Same-origin proxy: the browser only talks to the Next.js origin, so the httpOnly
  // session cookie works without cross-site cookies and API keys never reach the client.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
  experimental: {
    // AI generation can take longer than the default 30 s proxy timeout; a local model
    // (Ollama) with one validation retry needs several minutes in the worst case.
    proxyTimeout: 600_000,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
