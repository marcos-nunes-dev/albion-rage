// A zone's top-down map (the battle cards' thumbnail). The maps only change with a game patch.

import { minimapPng } from '../../../lib/zones'

export async function GET(_req: Request, ctx: { params: Promise<{ cluster: string }> }) {
  const png = minimapPng((await ctx.params).cluster)
  if (!png) return new Response('mapa não encontrado', { status: 404 })
  return new Response(new Uint8Array(png), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' },
  })
}
