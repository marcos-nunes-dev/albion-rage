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
    // a client's made-up entries stay left of the one the proxy wrote; two proxies in front: two from the right
    expect(clientIp(new Headers({ 'x-forwarded-for': '6.6.6.6, 1.1.1.1, 5.6.7.8' }))).toBe('5.6.7.8')
    expect(clientIp(new Headers({ 'x-forwarded-for': '6.6.6.6, 1.1.1.1, 5.6.7.8' }), 2)).toBe('1.1.1.1')
    expect(clientIp(new Headers({ 'x-forwarded-for': '5.6.7.8' }), 3)).toBe('5.6.7.8')
    // what is no address is none: a made-up X-Real-IP falls to the proxy's X-Forwarded-For, never a bucket of its own
    expect(clientIp(new Headers({ 'x-real-ip': 'anything-123', 'x-forwarded-for': '5.6.7.8' }))).toBe('5.6.7.8')
    expect(clientIp(new Headers({ 'x-forwarded-for': 'junk' }))).toBe('unknown')
  })

  it('an IPv6 visitor is their /64 (one connection holds the whole block)', () => {
    const ip = (a: string) => clientIp(new Headers({ 'x-real-ip': a }))
    expect(ip('2804:14c:5b:8000:1:2:3:4')).toBe('2804:14c:5b:8000::/64')
    expect(ip('2804:14c:5b:8000::ffff')).toBe('2804:14c:5b:8000::/64')
    expect(ip('2804:014c::1')).toBe('2804:14c:0:0::/64')
    expect(ip('::ffff:1.2.3.4')).toBe('::ffff:1.2.3.4')
  })
})
