import { NextResponse } from 'next/server'
import { originOf } from '../../lib/origin'
import { serverClient } from '../../lib/supabase'

export async function GET(request: Request) {
  const db = await serverClient()
  await db.auth.signOut()
  return NextResponse.redirect(`${originOf(request)}/`)
}
