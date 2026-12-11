// Requests per visitor (IP) to the routes that cost the server the most (a report rendered, an AI document,
// a link preview, several battles combined): a token bucket each, in memory. Loose for people (a report
// opens its tabs, a night's reports are opened one after the other); a script hammering them is told to
// wait (429 with Retry-After) instead of eating the server's CPU and memory for everyone.

/** A visitor's bucket: tokens left and when it was last filled. */
export interface Bucket {
  tokens: number
  at: number
}

export interface Limit {
  /** Tokens added per minute. */
  perMinute: number
  /** The most a bucket holds (the requests allowed at once). */
  burst: number
}

/** The routes' limits: reports (page, tabs, AI document, several battles) and link pictures apart. */
export const LIMITS = {
  report: { perMinute: 60, burst: 60 },
  // chat apps fetch previews from a few addresses for everyone who pastes a link
  image: { perMinute: 120, burst: 60 },
  // new several-battles reports started by one visitor (the server's own budget is in multi-report.ts)
  build: { perMinute: 2, burst: 3 },
} satisfies Record<string, Limit>

/** Buckets kept at most (a flood of addresses cleans the full ones first, then the oldest). */
const MAX_BUCKETS = 20_000

/**
 * Takes one token from `key`'s bucket. 0: allowed; else the seconds until a token is back. Pure but for
 * `buckets`, which it updates.
 */
export function take(buckets: Map<string, Bucket>, key: string, limit: Limit, now: number): number {
  const rate = limit.perMinute / 60_000
  const b = buckets.get(key) ?? { tokens: limit.burst, at: now }
  b.tokens = Math.min(limit.burst, b.tokens + Math.max(0, now - b.at) * rate)
  b.at = now
  buckets.delete(key)
  buckets.set(key, b)
  if (buckets.size > MAX_BUCKETS) prune(buckets, limit, now)
  if (b.tokens >= 1) {
    b.tokens -= 1
    return 0
  }
  return Math.max(1, Math.ceil((1 - b.tokens) / rate / 1000))
}

/** Drops the buckets that would be full by now (nothing to remember), then the least recently used. */
function prune(buckets: Map<string, Bucket>, limit: Limit, now: number): void {
  const rate = limit.perMinute / 60_000
  for (const [k, v] of buckets) if (v.tokens + (now - v.at) * rate >= limit.burst) buckets.delete(k)
  for (const k of buckets.keys()) {
    if (buckets.size <= MAX_BUCKETS / 2) break
    buckets.delete(k)
  }
}

/** An address as a proxy writes it (IPv4, or IPv6 in hex and colons); anything else is no address. */
const isIp = (s: string | undefined): s is string =>
  !!s && s.length <= 64 && (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s) || (/^[0-9a-f:.]+$/i.test(s) && s.includes(':')))

/**
 * The visitor's address. Railway's edge writes X-Real-IP itself (a client's own copy is replaced, staff
 * answers on station.railway.com, 2026): it comes first. Without it (another proxy, or none), the X-Forwarded-For
 * entry the trusted proxies wrote: the one `trustedHops` from the right (ANG_TRUSTED_PROXIES, default 1), since
 * the entries left of it come from the request and can be anything. A header that is no address counts as none.
 */
export function clientIp(headers: Headers, trustedHops = Number(process.env.ANG_TRUSTED_PROXIES) || 1): string {
  const real = headers.get('x-real-ip')?.trim()
  if (isIp(real)) return visitorOf(real)
  const chain = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
  const ip = chain.length ? chain[Math.max(0, chain.length - Math.max(1, trustedHops))] : undefined
  return isIp(ip) ? visitorOf(ip) : 'unknown'
}

/** An IPv6 address by its /64 (one connection holds the whole block, and could change address at will). */
function visitorOf(ip: string): string {
  if (!ip.includes(':') || /^::ffff:\d/i.test(ip)) return ip
  const [head = '', tail] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail != null && tail ? tail.split(':') : []
  const groups = tail == null ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
  return `${groups
    .slice(0, 4)
    .map((g) => (g || '0').toLowerCase().replace(/^0+(?=.)/, ''))
    .join(':')}::/64`
}

/** One set of buckets per limit for the whole server (Next bundles the routes apart). */
const shared = globalThis as typeof globalThis & { __angRate?: Record<string, Map<string, Bucket>> }
shared.__angRate ??= {}
const allBuckets = shared.__angRate

/** 0 when the request may go on; else the seconds the visitor should wait. */
export function rateLimited(request: Request | string, kind: keyof typeof LIMITS): number {
  allBuckets[kind] ??= new Map()
  return take(allBuckets[kind], typeof request === 'string' ? request : clientIp(request.headers), LIMITS[kind], Date.now())
}

/** Too many requests: try again in `seconds` (429 with Retry-After). */
export const tooManyResponse = (text: string, seconds: number) =>
  new Response(text, { status: 429, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': String(seconds) } })
