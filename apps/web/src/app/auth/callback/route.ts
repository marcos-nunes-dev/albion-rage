import { NextResponse } from 'next/server'
import { originOf } from '../../../lib/origin'
import { serverClient } from '../../../lib/supabase'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const origin = originOf(request)
  const code = url.searchParams.get('code')
  if (code) {
    const db = await serverClient()
    const { error } = await db.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(`${origin}/painel`)
  }
  return NextResponse.redirect(`${origin}/?erro=login`)
}
