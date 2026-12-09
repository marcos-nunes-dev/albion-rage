/**
 * A recording row's file is inside its own <session>/<user>/ folder, with no "." or ".." segment: the
 * storage client resolves the path as a URL, so "sid/uid/../../other/..." would read another folder
 * with the service key (the database refuses such paths too, recordings_path_no_dot_segments).
 */
export function inOwnFolder(row: { storage_path: string; session_id: string; user_id: string }): boolean {
  const parts = row.storage_path.split('/')
  return (
    parts.length >= 3 && parts[0] === row.session_id && parts[1] === row.user_id && parts.every((p) => p !== '' && p !== '.' && p !== '..')
  )
}
