// Publishes the built installer: the files go to a GitHub release of RELEASES_REPO (installer, blockmap,
// latest.yml read by the auto-updater; the installer is bigger than Supabase's free-plan file limit) and
// app_versions on the server announces the version, so every open app shows the update. Run after
// `pnpm --filter @ang/recorder run dist`, with `gh` logged in to an account that can write to the repo.
//
//   ANG_SUPABASE_URL=… ANG_SUPABASE_SERVICE_KEY=… pnpm --filter @ang/recorder run publish-release -- --notes "o que mudou" [--required]
//
// --required: the app refuses to record until updated (use when a game patch changed the protocol).

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { RELEASES_REPO } from './releases'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: { notes: { type: 'string', default: '' }, required: { type: 'boolean', default: false } },
})
const url = process.env.ANG_SUPABASE_URL
const key = process.env.ANG_SUPABASE_SERVICE_KEY
if (!url || !key) {
  console.error('Defina ANG_SUPABASE_URL e ANG_SUPABASE_SERVICE_KEY (service_role).')
  process.exit(1)
}
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version as string
const installer = `Albion-Rage-Setup-${version}.exe`
const files = [installer, `${installer}.blockmap`, 'latest.yml'].map((name) => join(root, 'release', name))

// the installer about to go out must know its server (0.8.2 shipped without it: sessions off, no updates)
const built = JSON.parse(readFileSync(join(root, 'release', 'win-unpacked', 'resources', 'server.json'), 'utf8'))
if (!built.url || !built.anonKey || !built.site) {
  console.error('O instalador em release/ foi gerado sem o servidor: gere de novo com ANG_SUPABASE_URL/ANON_KEY/ANG_SITE_URL.')
  process.exit(1)
}

const tag = `v${version}`
const gh = (args: string[]) => execFileSync('gh', [...args, '--repo', RELEASES_REPO], { stdio: 'inherit' })
const exists = (() => {
  try {
    execFileSync('gh', ['release', 'view', tag, '--repo', RELEASES_REPO], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()
if (exists) gh(['release', 'upload', tag, ...files, '--clobber'])
else
  gh([
    'release',
    'create',
    tag,
    ...files,
    '--title',
    `Albion Rage ${version}`,
    '--notes',
    values.notes || `Albion Rage ${version}`,
    '--latest',
  ])
console.log(`enviado ${tag} para github.com/${RELEASES_REPO}`)

const db = createClient(url, key, { auth: { persistSession: false } })
const { data: current } = await db.from('app_versions').select('minimum').eq('channel', 'stable').maybeSingle()
const { error } = await db.from('app_versions').upsert({
  channel: 'stable',
  latest: version,
  minimum: values.required ? version : (current?.minimum ?? version),
  notes: values.notes,
  download_url: `https://github.com/${RELEASES_REPO}/releases/download/${tag}/${installer}`,
  updated_at: new Date().toISOString(),
})
if (error) throw new Error(error.message)
console.log(`Versão ${version} publicada${values.required ? ' (obrigatória)' : ''}.`)
