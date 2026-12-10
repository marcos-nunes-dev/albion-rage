// A database answer read as the site needs it: a failed read throws (the page shows its error, the
// route answers 500, and onRequestError logs it in ops_runs). Never read a failure as "nothing there":
// a database blip once unlisted battles, and turned real battles and sessions into 404s.

/** The data of a Supabase answer; throws with `what` when the read failed. null data = nothing there. */
export function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  return res.data
}
