// Where a form posts back to. Only same-site paths: "//evil.com" and "/\evil.com" are other sites to a browser.

export function safeBack(value: unknown): string {
  const to = typeof value === 'string' ? value : '/'
  // no control characters: a browser drops a tab or a newline from an address, so "/\t/evil.com" is "//evil.com"
  // biome-ignore lint/suspicious/noControlCharactersInRegex: refusing them is the point
  return /^\/(?![/\\])/.test(to) && !/[\x00-\x1f\x7f]/.test(to) ? to : '/'
}

/** Sets one query parameter (replacing an earlier value, so retries do not pile up). */
export function withParam(to: string, key: string, value: string): string {
  const url = new URL(to, 'http://site.local')
  url.searchParams.set(key, value)
  return `${url.pathname}${url.search}`
}
