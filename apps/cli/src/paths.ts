// Path resolution for the CLI. `pnpm ang ...` runs inside apps/cli, so user-supplied paths are
// resolved against the directory the command was typed in (INIT_CWD), not the package folder.

import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
export const DEFAULT_COMP = join(REPO_ROOT, 'configs', 'comps', 'kite-sliced.json')
/** Explicit so the bundled CLI (dist/) finds the data too; see `pnpm run game-data`. */
export const GAME_DATA_DIR = join(REPO_ROOT, 'packages', 'game-data', 'generated')
export const MINI_GAME_DATA_DIR = join(REPO_ROOT, 'packages', 'game-data', 'fixtures', 'mini')

const invocationDir = process.env.INIT_CWD ?? process.cwd()

export function userPath(path: string): string {
  return isAbsolute(path) ? path : resolve(invocationDir, path)
}
