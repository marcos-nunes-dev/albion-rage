// Bundles the app: main (ESM, Node), preload (CJS, sandboxed) and the window (browser).
// `--preview` builds the window alone with a simulated recording and fights list (no Electron), for design work.

import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TOKENS_CSS } from '@ang/brand'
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
  writeFileSync(join(dir, 'brand.css'), TOKENS_CSS)
  bundleFonts(dir)
}

/** The brand fonts, bundled (the window works offline and its CSP allows only local files). */
function bundleFonts(dir: string) {
  const fromBrand = createRequire(join(root, '../../packages/brand/package.json'))
  const faces: [family: string, pkg: string, file: string, weights: string][] = [
    ['Figtree Variable', '@fontsource-variable/figtree', 'figtree-latin-wght-normal.woff2', '300 900'],
    ['Figtree Variable', '@fontsource-variable/figtree', 'figtree-latin-ext-wght-normal.woff2', '300 900'],
    ['Saira Variable', '@fontsource-variable/saira', 'saira-latin-wght-normal.woff2', '100 900'],
    ['Saira Variable', '@fontsource-variable/saira', 'saira-latin-ext-wght-normal.woff2', '100 900'],
  ]
  mkdirSync(join(dir, 'fonts'), { recursive: true })
  const css = faces.map(([family, pkg, file, weights]) => {
    cpSync(fromBrand.resolve(`${pkg}/files/${file}`), join(dir, 'fonts', file))
    const range = file.includes('latin-ext')
      ? 'U+0100-02BA, U+1E00-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF'
      : 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'
    return `@font-face { font-family: '${family}'; font-style: normal; font-display: swap; font-weight: ${weights}; src: url(fonts/${file}) format('woff2-variations'); unicode-range: ${range}; }`
  })
  writeFileSync(join(dir, 'fonts.css'), css.join('\n'))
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
    external: ['electron', 'electron-updater'],
    // CommonJS dependencies inside an ESM bundle still call require().
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  })
  // the fights search's reader, run in a worker thread (main/scan-worker.ts)
  await build({
    entryPoints: [join(root, 'src/main/scan-worker.ts')],
    outfile: join(out, 'scan-worker.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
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
