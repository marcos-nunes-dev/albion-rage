import type { NextConfig } from 'next'
// Next's own list is not a public export: check this path when Next is updated (the build fails if it moves)
import { HTML_LIMITED_BOT_UA_RE } from 'next/dist/shared/lib/router/utils/html-bots'
import { PREVIEW_BOTS } from './src/lib/preview-bots'

const config: NextConfig = {
  // Workspace packages ship TypeScript sources.
  transpilePackages: [
    '@ang/brand',
    '@ang/i18n',
    '@ang/report',
    '@ang/analysis',
    '@ang/albion',
    '@ang/game-data',
    '@ang/protocol',
    '@ang/server',
    '@ang/session',
  ],
  // Type checking is done by the repository's `pnpm typecheck` (TypeScript 7).
  typescript: { ignoreBuildErrors: true },
  // The chat apps' crawlers (src/lib/preview-bots.ts) get a page's link preview up front, not streamed after
  // its head: Next's own list (search engines and the like), and ours (Telegram, Embedly, Pinterest…).
  htmlLimitedBots: new RegExp(`${HTML_LIMITED_BOT_UA_RE.source}|${PREVIEW_BOTS.source}`, 'i'),
  // Development: the app talks to the local Supabase on 127.0.0.1.
  allowedDevOrigins: ['127.0.0.1'],
  // One address for the site: www.albionrage.com goes to albionrage.com (the old Railway address keeps
  // working as it is: installed apps and shared links point at it)
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.albionrage.com' }],
        destination: 'https://albionrage.com/:path*',
        permanent: true,
      },
    ]
  },
  // Basic hardening for every page (the reports add their own strict Content-Security-Policy).
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // only this site may frame its pages (the session page embeds its report)
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        ],
      },
    ]
  },
}

export default config
