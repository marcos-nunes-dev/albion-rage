// The chart library the report's file inlines (it works offline): @ang/report does no I/O, so the CLI
// reads the bundle and hands it over (RenderOptions.echartsSource).

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
let source: string | null = null

/** echarts/dist/echarts.min.js, read once. */
export function echartsSource(): string {
  source ??= readFileSync(require.resolve('echarts/dist/echarts.min.js'), 'utf8')
  return source
}
