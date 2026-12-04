// Which failures go away by trying again. A job that fails with one of these is retried later as it
// was; any other failure is recorded on the session or battle (it would fail the same way again).

/** The network, a timeout, or the server busy or down for a moment (5xx, rate limits): try again. */
const TRANSIENT =
  /^download |fetch failed|network|timeout|timed out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|\b50[0-4]\b|bad gateway|service unavailable|gateway timeout|too many requests|rate limit/i

export function isTransient(message: string | null | undefined): boolean {
  return !!message && TRANSIENT.test(message)
}
