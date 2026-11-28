// Builds the Windows installer (release/). Needs, before running:
//  - the capture helper: recorder-py -> resources/bin/ang-capture.exe (see recorder-py/build-helper.ps1);
//  - the game data: `pnpm run game-data` at the repo root;
//  - the app's server: ANG_SUPABASE_URL and ANG_SUPABASE_ANON_KEY (public anon key) in the environment.
//    Without them the installer still works, with fight sessions off.

import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const fail = (message: string) => {
  console.error(message)
  process.exit(1)
}

if (!existsSync(join(root, 'resources/bin/ang-capture.exe')))
  fail('Falta resources/bin/ang-capture.exe: rode recorder-py/build-helper.ps1.')
if (!existsSync(join(root, '../../packages/game-data/generated/meta.json')))
  fail('Faltam os dados do jogo: rode `pnpm run game-data` na raiz.')

const url = process.env.ANG_SUPABASE_URL ?? ''
const anonKey = process.env.ANG_SUPABASE_ANON_KEY ?? ''
if (!url || !anonKey) console.warn('Aviso: sem ANG_SUPABASE_URL/ANG_SUPABASE_ANON_KEY o instalador sai com as sessões de luta desligadas.')
// the site's address goes in the session links the caller shares
const site = process.env.ANG_SITE_URL ?? ''
writeFileSync(
  join(root, 'resources/server.json'),
  JSON.stringify({ ...(url && anonKey ? { url, anonKey } : {}), ...(site ? { site } : {}) }),
)

// The auto-updater reads latest.yml from the server's public releases bucket (see scripts/publish.ts).
const feed = url ? ['-c.publish.provider=generic', `-c.publish.url=${url}/storage/v1/object/public/releases`] : []
execFileSync(process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder', ['--win', 'nsis', '--publish', 'never', ...feed], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
