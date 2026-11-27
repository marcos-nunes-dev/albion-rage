// Discord login: Supabase sends the player to Discord and back to /auth/callback.

import { NextResponse } from 'next/server'
import { originOf } from '../../lib/origin'
import { serverClient } from '../../lib/supabase'

export async function GET(request: Request) {
  const origin = originOf(request)
  const db = await serverClient()
  const { data, error } = await db.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: `${origin}/auth/callback` } })
  if (error || !data.url) return NextResponse.redirect(`${origin}/?erro=login`)
  return NextResponse.redirect(data.url)
}
