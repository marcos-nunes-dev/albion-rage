/** The site's own address, for a request that names a host the site does not answer to. */
const CANONICAL = 'https://albionrage.com'
/** The hosts the site answers to: its domain, its old Railway address (older apps link it). */
const OWN_HOST = /^(?:(?:www\.)?albionrage\.com|web-production-0c53f418\.up\.railway\.app)$/i
/** Local development's, only off Railway: a request naming localhost in production left a local link in /ia, kept for every reader. */
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i
const ON_RAILWAY = !!process.env.RAILWAY_DEPLOYMENT_ID

/**
 * This site's address as the visitor reached it (links in previews must be absolute), from the
 * forwarded headers only when they name one of the site's own hosts: those headers come from the
 * request, and the address goes into cached pages every later reader gets (/ia, llms.txt).
 */
export function originFrom(
  forwardedHost: string | null,
  host: string | null,
  forwardedProto: string | null,
  production = ON_RAILWAY,
): string {
  const name = (forwardedHost ?? host ?? '').split(',')[0]?.trim() ?? ''
  const local = !production && LOCAL_HOST.test(name)
  if (!local && !OWN_HOST.test(name)) return CANONICAL
  const proto = forwardedProto?.split(',')[0]?.trim().toLowerCase()
  // the public site is https only; local development is http unless the proxy says otherwise
  return `${local && proto !== 'https' ? 'http' : 'https'}://${name.toLowerCase()}`
}
