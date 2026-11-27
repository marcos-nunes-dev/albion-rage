import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/bin.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  // Bundle the workspace packages (they ship TypeScript sources only).
  noExternal: [/^@ang\//],
  banner: { js: '#!/usr/bin/env node' },
  clean: true,
})
