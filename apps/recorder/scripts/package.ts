// Builds the Windows installer (release/). Needs, before running:
//  - the capture helper: recorder-py -> resources/bin/ang-capture/ (see recorder-py/build-helper.ps1);
//  - the game data: `pnpm run game-data` at the repo root;
//  - the app's server: ANG_SUPABASE_URL, ANG_SUPABASE_ANON_KEY (public anon key) and ANG_SITE_URL in the
//    environment (the web service's NEXT_PUBLIC_SUPABASE_URL/ANON_KEY). Without them the build stops: an
//    installer without its server shipped as 0.8.2 (sessions off, and it never sees the next version).
//    `-- --no-server` builds one anyway, for a local test.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { RELEASES_REPO } from './releases'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const fail = (message: string) => {
  console.error(message)
  process.exit(1)
}

const helper = join(root, 'resources/bin/ang-capture/ang-capture.exe')
if (!existsSync(helper)) fail('Falta resources/bin/ang-capture/ang-capture.exe: rode recorder-py/build-helper.ps1.')
// the helper is stamped with the app's version (build-helper.ps1): a stale one would ship old capture code
const appVersion = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version
if (process.platform === 'win32') {
  const helperVersion = execFileSync(
    'powershell',
    ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${helper.replace(/'/g, "''")}').VersionInfo.FileVersion`],
    {
      encoding: 'utf8',
    },
  ).trim()
  if (helperVersion !== appVersion)
    fail(`O ang-capture.exe é da versão ${helperVersion || '(sem versão)'}, o app é ${appVersion}: rode recorder-py/build-helper.ps1.`)
}
if (!existsSync(join(root, '../../packages/game-data/generated/meta.json')))
  fail('Faltam os dados do jogo: rode `pnpm run game-data` na raiz.')

const url = process.env.ANG_SUPABASE_URL ?? ''
const anonKey = process.env.ANG_SUPABASE_ANON_KEY ?? ''
// the site's address: the "Ver relatório" of a sent fight
const site = process.env.ANG_SITE_URL ?? ''
if ((!url || !anonKey || !site) && !process.argv.includes('--no-server'))
  fail('Faltam ANG_SUPABASE_URL, ANG_SUPABASE_ANON_KEY e ANG_SITE_URL: sem eles o instalador sai sem servidor (sem login nem envio).')
// The auto-updater reads latest.yml + the installer from the GitHub releases (see scripts/publish.ts):
// the installer is bigger than Supabase's free-plan file limit.
const releases = `https://github.com/${RELEASES_REPO}/releases/latest/download`
writeFileSync(
  join(root, 'resources/server.json'),
  JSON.stringify({ ...(url && anonKey ? { url, anonKey } : {}), ...(site ? { site } : {}), releases }),
)

const feed = ['-c.publish.provider=generic', `-c.publish.url=${releases}`]
execFileSync(process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder', ['--win', 'nsis', '--publish', 'never', ...feed], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
