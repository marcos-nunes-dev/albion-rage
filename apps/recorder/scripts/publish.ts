// Publishes the built installer to the app's server: the files go to the public `releases` bucket
// (installer, blockmap, latest.yml read by the auto-updater) and app_versions announces the version,
// so every open app shows the update. Run after `pnpm --filter @ang/recorder run dist`.
//
//   ANG_SUPABASE_URL=… ANG_SUPABASE_SERVICE_KEY=… pnpm --filter @ang/recorder run publish-release -- --notes "o que mudou" [--required]
//
// --required: the app refuses to record until updated (use when a game patch changed the protocol).

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createClient } from '@supabase/supabase-js'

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
const installer = `Albion-Recorder-Setup-${version}.exe`
const files: [name: string, contentType: string][] = [
  [installer, 'application/vnd.microsoft.portable-executable'],
  [`${installer}.blockmap`, 'application/octet-stream'],
  ['latest.yml', 'text/yaml'],
]

const db = createClient(url, key, { auth: { persistSession: false } })
for (const [name, contentType] of files) {
  const bytes = readFileSync(join(root, 'release', name))
  const { error } = await db.storage.from('releases').upload(name, bytes, { contentType, upsert: true, cacheControl: '60' })
  if (error) throw new Error(`${name}: ${error.message}`)
  console.log(`enviado ${name} (${(bytes.length / 1024 / 1024).toFixed(1)} MB)`)
}
const { data: current } = await db.from('app_versions').select('minimum').eq('channel', 'stable').maybeSingle()
const { error } = await db.from('app_versions').upsert({
  channel: 'stable',
  latest: version,
  minimum: values.required ? version : (current?.minimum ?? version),
  notes: values.notes,
  download_url: db.storage.from('releases').getPublicUrl(installer).data.publicUrl,
  updated_at: new Date().toISOString(),
})
if (error) throw new Error(error.message)
console.log(`Versão ${version} publicada${values.required ? ' (obrigatória)' : ''}.`)
