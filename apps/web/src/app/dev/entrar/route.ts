// Development only (local Supabase test accounts): sign in without Discord to exercise the site.
// Disabled unless ANG_DEV_LOGIN=1 and never in a production build.

import { NextResponse } from 'next/server'
import { originOf } from '../../../lib/origin'
import { serverClient } from '../../../lib/supabase'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const origin = originOf(request)
  if (process.env.NODE_ENV === 'production' || process.env.ANG_DEV_LOGIN !== '1') return new Response('Not found', { status: 404 })
  const db = await serverClient()
  const { error } = await db.auth.signInWithPassword({ email: url.searchParams.get('email') ?? '', password: 'dev-password-1' })
  return NextResponse.redirect(`${origin}${error ? '/?erro=login' : '/painel'}`)
}
