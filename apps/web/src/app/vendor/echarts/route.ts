// The chart library of the battle reports as its own file: the version is in the address
// (lib/report-response.ts, echartsUrl), so the browser keeps it for good instead of downloading ~1 MB
// more in every report page.

import { echartsSource } from '../../../lib/report-response'

export const runtime = 'nodejs'

export function GET(): Response {
  return new Response(echartsSource(), {
    headers: {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
