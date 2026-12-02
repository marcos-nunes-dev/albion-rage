// The site's server reports to ops_runs (lib/ops.ts, docs/observabilidade.md): a heartbeat from start,
// and every error a request hits.

import type { Instrumentation } from 'next'

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { startHeartbeat } = await import('./lib/ops')
  startHeartbeat()
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { report } = await import('./lib/ops')
  const message = error instanceof Error ? error.message : String(error)
  const digest = typeof error === 'object' && error !== null && 'digest' in error ? String(error.digest) : undefined
  await report('error', false, request.path.split('?')[0] ?? null, {
    message: message.slice(0, 300),
    digest,
    method: request.method,
    route: context.routePath,
    type: context.routeType,
  })
}
