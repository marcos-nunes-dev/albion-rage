import type { NextConfig } from 'next'

const config: NextConfig = {
  // Workspace packages ship TypeScript sources.
  transpilePackages: ['@ang/brand', '@ang/report', '@ang/analysis', '@ang/albion', '@ang/game-data', '@ang/protocol'],
  // Type checking is done by the repository's `pnpm typecheck` (TypeScript 7).
  typescript: { ignoreBuildErrors: true },
  // Development: the app talks to the local Supabase on 127.0.0.1.
  allowedDevOrigins: ['127.0.0.1'],
}

export default config
