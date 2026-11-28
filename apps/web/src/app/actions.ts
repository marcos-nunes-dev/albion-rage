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
  const { error } = await publicClient().rpc('unlock_report', { p_session: session, p_password: password })
  if (error) {
    await forgetPassword(session)
    redirect(withParam(back(formData), 'erro', 'senha'))
  }
  await rememberPassword(session, password)
  redirect(back(formData))
}

export async function deleteSession(formData: FormData) {
  const session = String(formData.get('session') ?? '')
  // empty when the page was unlocked with the caller password itself
  const password = String(formData.get('password') ?? '') || ((await savedPassword(session)) ?? '')
  const { error } = await publicClient().rpc('delete_session', { p_session: session, p_caller_password: password })
  if (error) redirect(withParam(back(formData), 'erro', 'caller'))
  await forgetPassword(session)
  redirect('/?excluida=1')
}
