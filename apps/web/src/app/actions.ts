'use server'

// Password unlock and soft delete of a session's report. No accounts: the passwords the caller chose
// when opening the session in the app are the only keys.

import { redirect } from 'next/navigation'
import { safeBack, withParam } from '../lib/paths'
import { forgetPassword, publicClient, rememberPassword, savedPassword } from '../lib/supabase'

const back = (formData: FormData) => safeBack(formData.get('back'))

export async function unlockSession(formData: FormData) {
  const session = String(formData.get('session') ?? '')
  const password = String(formData.get('password') ?? '')
  const { data, error } = await publicClient().rpc('unlock_report', { p_session: session, p_password: password })
  const ok = (data as { ok: boolean }[] | null)?.[0]?.ok === true
  if (error || !ok) {
    await forgetPassword(session)
    redirect(withParam(back(formData), 'erro', error?.hint === 'locked' ? 'bloqueada' : 'senha'))
  }
  await rememberPassword(session, password)
  redirect(back(formData))
}

export async function deleteSession(formData: FormData) {
  const session = String(formData.get('session') ?? '')
  // empty when the page was unlocked with the caller password itself
  const password = String(formData.get('password') ?? '') || ((await savedPassword(session)) ?? '')
  const { data, error } = await publicClient().rpc('delete_session', { p_session: session, p_caller_password: password })
  if (error || data !== true) redirect(withParam(back(formData), 'erro', error?.hint === 'locked' ? 'bloqueada' : 'caller'))
  await forgetPassword(session)
  redirect('/?excluida=1')
}
