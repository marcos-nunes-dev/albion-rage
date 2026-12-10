import { describe, expect, it } from 'vitest'
import { type Bucket, clientIp, take } from '../src/lib/rate-limit'

describe('requests per visitor', () => {
  const limit = { perMinute: 60, burst: 5 }

  it('a burst goes through, then waits for the bucket to refill', () => {
    const buckets = new Map<string, Bucket>()
    for (let i = 0; i < 5; i++) expect(take(buckets, 'a', limit, 0)).toBe(0)
    expect(take(buckets, 'a', limit, 0)).toBe(1)
    // another visitor is not affected
    expect(take(buckets, 'b', limit, 0)).toBe(0)
    // a second later, one more
    expect(take(buckets, 'a', limit, 1000)).toBe(0)
    expect(take(buckets, 'a', limit, 1000)).toBeGreaterThan(0)
    // a minute later, the whole burst again (never more than it)
    for (let i = 0; i < 5; i++) expect(take(buckets, 'a', limit, 61_000)).toBe(0)
    expect(take(buckets, 'a', limit, 61_000)).toBeGreaterThan(0)
  })

  it("the visitor's address from the proxy's headers, never the ones the request made up", () => {
    expect(clientIp(new Headers({ 'x-real-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9' }))).toBe('1.2.3.4')
    expect(clientIp(new Headers({ 'x-forwarded-for': '9.9.9.9, 5.6.7.8' }))).toBe('5.6.7.8')
    expect(clientIp(new Headers())).toBe('unknown')
  })
})
