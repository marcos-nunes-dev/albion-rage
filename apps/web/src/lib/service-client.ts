// The site's service-key client, for what only the server may do: read the reports' private files
// (stored-reports.ts) and write the site's own telemetry (ops.ts). Never imported by a client file.

import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_URL } from './env'

let service: SupabaseClient | null = null

/** The service-key client, or null when the key is not configured (local development without it). */
export function serviceClientOrNull(): SupabaseClient | null {
  const key = process.env.ANG_SUPABASE_SERVICE_KEY
  if (!key) return null
  service ??= createClient(SUPABASE_URL, key, { auth: { persistSession: false } })
  return service
}

export function serviceClient(): SupabaseClient {
  const client = serviceClientOrNull()
  if (!client) throw new Error('ANG_SUPABASE_SERVICE_KEY não configurada no servidor do site')
  return client
}
