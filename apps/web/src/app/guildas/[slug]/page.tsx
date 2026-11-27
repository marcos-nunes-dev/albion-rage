import { revalidatePath } from 'next/cache'
import { notFound, redirect } from 'next/navigation'
import { fmtDate, guildMembers, type MemberRow, ROLE_PT } from '../../../lib/data'
import { currentUser, serverClient } from '../../../lib/supabase'

export const dynamic = 'force-dynamic'

/** Admin/officer actions. The server's policies decide (an officer can only block members, etc.). */
async function act(formData: FormData) {
  'use server'
  const slug = String(formData.get('slug'))
  const userId = String(formData.get('user'))
  const patch: Record<string, string> = {}
  const status = formData.get('status')
  const role = formData.get('role')
  if (status === 'active' || status === 'blocked') patch.status = status
  if (role === 'member' || role === 'officer' || role === 'admin') patch.role = role
  const db = await serverClient()
  await db.from('guild_members').update(patch).eq('guild_slug', slug).eq('user_id', userId)
  revalidatePath(`/guildas/${slug}`)
}

function actions(slug: string, me: MemberRow | undefined, m: MemberRow) {
  if (!me || me.userId === m.userId || me.status !== 'active') return null
  const canManage = me.role === 'admin' || (me.role === 'officer' && m.role === 'member')
  if (!canManage) return null
  const button = (label: string, field: 'status' | 'role', value: string) => (
    <form action={act} className="inline-form" key={`${field}-${value}`}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="user" value={m.userId} />
      <input type="hidden" name={field} value={value} />
      <button className="btn small" type="submit">
        {label}
      </button>
    </form>
  )
  return (
    <>
      {m.status === 'active' ? button('Bloquear', 'status', 'blocked') : button('Desbloquear', 'status', 'active')}
      {me.role === 'admin' && m.role === 'member' ? button('Tornar oficial', 'role', 'officer') : null}
      {me.role === 'admin' && m.role === 'officer' ? button('Tornar membro', 'role', 'member') : null}
    </>
  )
}

export default async function Guilda({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { db, user } = await currentUser()
  if (!user) redirect('/')
  const { data: guild } = await db.from('guilds').select('slug, name, alliance_name').eq('slug', slug).maybeSingle()
  if (!guild) notFound()
  const members = await guildMembers(db, slug)
  const me = members.find((m) => m.userId === user.id)

  return (
    <main>
      <div className="head">
        <div>
          <p className="eyebrow">Guilda{guild.alliance_name ? ` · ${guild.alliance_name}` : ''}</p>
          <h1>{guild.name}</h1>
          <p className="dim">
            {members.length} membro{members.length === 1 ? '' : 's'} com o app. O primeiro a entrar vira admin; admins e oficiais podem
            bloquear quem não é da guilda.
          </p>
        </div>
      </div>
      <section className="card">
        <table>
          <thead>
            <tr>
              <th>Jogador</th>
              <th>Personagens</th>
              <th>Função</th>
              <th>Entrou</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.userId}>
                <td>
                  <b>{m.name}</b>
                  {m.userId === user.id ? <span className="dim"> (você)</span> : null}
                </td>
                <td>{m.characters.join(', ') || <span className="dim">—</span>}</td>
                <td>
                  {m.status === 'blocked' ? (
                    <span className="pill bad">Bloqueado</span>
                  ) : (
                    <span className="pill accent">{ROLE_PT[m.role]}</span>
                  )}
                </td>
                <td className="dim">{fmtDate(m.joinedAt)}</td>
                <td className="num">{actions(slug, me, m)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  )
}
