// Bundles the app: main (ESM, Node), preload (CJS, sandboxed) and the window (browser).
// `--preview` builds the window alone with a simulated session (no Electron), for design work.

import { cpSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const preview = process.argv.includes('--preview')
const out = join(root, 'dist')

const renderer = async (entry: string, dir: string) => {
  mkdirSync(dir, { recursive: true })
  await build({
    entryPoints: [join(root, 'src/renderer', entry)],
    outfile: join(dir, 'app.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome130',
  })
  cpSync(join(root, 'src/renderer/index.html'), join(dir, 'index.html'))
  cpSync(join(root, 'src/renderer/styles.css'), join(dir, 'styles.css'))
}

if (preview) {
  await renderer('preview.ts', join(out, 'preview'))
  console.log(`Prévia: ${join(out, 'preview', 'index.html')}`)
} else {
  await build({
    entryPoints: [join(root, 'src/main/main.ts')],
    outfile: join(out, 'main.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    external: ['electron', 'uiohook-napi', 'electron-updater'],
    // CommonJS dependencies inside an ESM bundle still call require().
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  })
  await build({
    entryPoints: [join(root, 'src/preload.ts')],
    outfile: join(out, 'preload.cjs'),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['electron'],
  })
  await renderer('app.ts', join(out, 'renderer'))
  console.log(`App: ${out}`)
}
