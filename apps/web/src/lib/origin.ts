/** The address the player actually used (Next may report localhost for 127.0.0.1): login cookies are per host. */
export function originOf(request: Request): string {
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  const proto = request.headers.get('x-forwarded-proto') ?? new URL(request.url).protocol.replace(':', '')
  return host ? `${proto}://${host}` : new URL(request.url).origin
}
