import { redirect } from 'next/navigation'

/**
 * The invite links of the live sessions (2026-12-04: gone, the app records all the time and the player
 * sends each fight): an old link shared on Discord goes to the app's page instead of a dead end.
 */
export default function OldInvite(): never {
  redirect('/baixar')
}
