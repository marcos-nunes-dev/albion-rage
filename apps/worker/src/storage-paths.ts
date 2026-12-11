/**
 * The only shape a recording's file has: `<session uuid>/<user uuid>/<file>`, the file made of letters,
 * digits, `_`, `-` and `.` (never two dots in a row), as the app names it
 * (`<character>-<time>.<n>-<map>.sessao-<id8>-<from>.p<k>.ndjson.gz`). The storage client resolves the
 * path as a URL, so anything else could name another folder with the service key. The database holds the
 * same rule (recording_path_ok, used by the recordings constraint and the storage policies).
 */
export const RECORDING_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,254}$/

export function recordingPathOk(path: string): boolean {
  return RECORDING_PATH.test(path) && !path.includes('..')
}

/** A recording row's file is inside its own <session>/<user>/ folder and has the shape above. */
export function inOwnFolder(row: { storage_path: string; session_id: string; user_id: string }): boolean {
  if (!recordingPathOk(row.storage_path)) return false
  const [session, user] = row.storage_path.split('/')
  return session === row.session_id && user === row.user_id
}
