import type { NextConfig } from 'next';
import { staticSecurityHeaders } from './src/server/http/security-headers';

const nextConfig: NextConfig = {
  // INGENIUM_DIST_DIR lets CI / verification builds use their own output folder (e.g. .next-ci) so they never overwrite the
  // .next of `next dev` (copied from Keystone).
  distDir: process.env.INGENIUM_DIST_DIR || '.next',
  // Security headers on every response, static assets included (the per-request Content-Security-Policy is set by
  // src/proxy.ts). HSTS only in production builds.
  poweredByHeader: false,
  // Lot 2b: a deliverable deposited in Codex is relayed through a Server Function (Codex's own limit: 50 MB, CODEX_MAX_FILE_MB);
  // the body is read once and forgotten, never stored (Norma P-6). The proxy buffers the same size.
  experimental: {
    serverActions: { bodySizeLimit: '51mb' },
    proxyClientMaxBodySize: '51mb',
  },
  async headers() {
    return [{ source: '/:path*', headers: staticSecurityHeaders(process.env.NODE_ENV === 'production') }];
  },
};

export default nextConfig;
