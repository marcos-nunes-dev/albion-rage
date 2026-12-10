// Which failures go away by trying again. A job that fails with one of these is retried later as it
// was; any other failure is recorded on the session or battle (it would fail the same way again).

/**
 * The network, a timeout, the server busy or down for a moment (5xx, rate limits), or a report file the
 * storage did not take (2026-12-10: an upload failed with an empty message and the session kept the old file
 * for good): try again.
 */
const TRANSIENT =
  /^download |fetch failed|network|timeout|timed out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|\b50[0-4]\b|bad gateway|service unavailable|gateway timeout|too many requests|rate limit|falha ao gravar o relatório/i

export function isTransient(message: string | null | undefined): boolean {
  return !!message && TRANSIENT.test(message)
}
