import type { NextConfig } from 'next'

const isProduction = process.env.NODE_ENV === 'production'
// Checked here as well, so that neither a build nor a start gets past it.
if (isProduction && process.env.TEST_LOGIN === '1') throw new Error('TEST_LOGIN is on. A production build never starts with it, because anybody could sign in as anybody.')

const rooms = new URL(process.env.ROOMS_URL || 'http://localhost:8787')
const socket = `${rooms.protocol === 'https:' ? 'wss' : 'ws'}://${rooms.host}`
const policy = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${isProduction ? '' : " 'unsafe-eval'"}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
  `connect-src 'self' ${socket}${isProduction ? '' : ' ws:'}`, "object-src 'none'", "base-uri 'self'", "form-action 'self' https://accounts.google.com", "frame-ancestors 'none'",
].join('; ')

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Next would otherwise write an AGENTS.md into this folder.
  agentRules: false,
  experimental: { agentUpgrade: false },
  reactStrictMode: true,
  typedRoutes: true,
  distDir: process.env.NEXT_DIST || '.next',
  transpilePackages: ['@last-tram/bots', '@last-tram/protocol', '@last-tram/scene', '@last-tram/sim'],
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  outputFileTracingIncludes: { '/api/**': ['./drizzle/**'] },
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'Content-Security-Policy', value: policy },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
      { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
    ],
  }],
}

export default config
