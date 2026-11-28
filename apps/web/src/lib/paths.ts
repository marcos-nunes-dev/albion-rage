// Where a form posts back to. Only same-site paths: "//evil.com" and "/\evil.com" are other sites to a browser.

export function safeBack(value: unknown): string {
  const to = typeof value === 'string' ? value : '/'
  return /^\/(?![/\\])/.test(to) && !/[\r\n]/.test(to) ? to : '/'
}

/** Sets one query parameter (replacing an earlier value, so retries do not pile up). */
export function withParam(to: string, key: string, value: string): string {
  const url = new URL(to, 'http://site.local')
  url.searchParams.set(key, value)
  return `${url.pathname}${url.search}`
}
