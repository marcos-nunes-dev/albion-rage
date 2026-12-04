// A value the whole server shares for a while (the published app version, the site's totals): every
// page asked the database for it, and it changes far slower than pages are opened.

/**
 * `fn` called at most once per `ms`; concurrent callers share the call. A null or failed result is not kept.
 * One value for the whole server: never wrap anything that reads the request (cookies, language, a session).
 */
export function shared<T>(ms: number, fn: () => Promise<T | null>): () => Promise<T | null> {
  let kept: { at: number; value: Promise<T | null> } | null = null
  return () => {
    if (kept && Date.now() - kept.at < ms) return kept.value
    const value = fn()
    const mine = { at: Date.now(), value }
    kept = mine
    const drop = () => {
      if (kept === mine) kept = null
    }
    value.then((v) => v ?? drop(), drop)
    return value
  }
}
