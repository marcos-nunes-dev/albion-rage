'use server'

// Password unlock and soft delete of a session's report. No accounts: the passwords the caller chose
// when opening the session in the app are the only keys.

import { LANG_COOKIE, parseLang } from '@ang/i18n'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { isUuid } from '../lib/links'
import { safeBack, withParam } from '../lib/paths'
import { forgetPassword, publicClient, rememberPassword, savedPassword } from '../lib/supabase'

const back = (formData: FormData) => safeBack(formData.get('back'))
/** The form's session id; a forged one goes back to the page (it names the password cookie). */
function sessionOf(formData: FormData): string {
  const session = String(formData.get('session') ?? '')
  if (!isUuid(session)) redirect(back(formData))
  return session
}

export async function unlockSession(formData: FormData) {
  const session = sessionOf(formData)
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
  const session = sessionOf(formData)
  // empty when the page was unlocked with the caller password itself
  const password = String(formData.get('password') ?? '') || ((await savedPassword(session)) ?? '')
  const { data, error } = await publicClient().rpc('delete_session', { p_session: session, p_caller_password: password })
  if (error || data !== true) redirect(withParam(back(formData), 'erro', error?.hint === 'locked' ? 'bloqueada' : 'caller'))
  await forgetPassword(session)
  redirect('/?excluida=1')
}

/** The reader's language (the switch in the header): kept a year in the lang cookie. */
export async function setLang(lang: string) {
  const chosen = parseLang(lang)
  if (!chosen) return
  ;(await cookies()).set(LANG_COOKIE, chosen, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
}
