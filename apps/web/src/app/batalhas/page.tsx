import type { Metadata } from 'next'
import Link from 'next/link'
import { LISTED_TIP, Tip } from '../../components/tip'
import { BattleDays, BattleHeader, BattleItem } from '../../components/visual'
import { type BattleSort, listBattles } from '../../lib/battles'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Batalhas' }

const PAGE = 30
const SORTS: [BattleSort, string][] = [
  ['recent', 'Recentes'],
  ['players', 'Maiores'],
  ['kills', 'Mais abates'],
]
const SIZES = [0, 20, 40, 80]

type Params = { q?: string; p?: string; ordem?: string; min?: string }

/** Every public battle: search, size and order, a page at a time, newest grouped by day. */
export default async function Batalhas({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const q = params.q ?? ''
  const page = Math.max(0, Number.parseInt(params.p ?? '0', 10) || 0)
  const sort: BattleSort = SORTS.some(([s]) => s === params.ordem) ? (params.ordem as BattleSort) : 'recent'
  const min = SIZES.includes(Number(params.min)) ? Number(params.min) : 0
  const { battles, more, total } = await listBattles({ q, page, sort, min, size: PAGE })
  const pages = Math.max(1, Math.ceil(total / PAGE))

  const link = (change: Partial<{ q: string; p: number; ordem: BattleSort; min: number }>) => {
    const next = { q, p: 0, ordem: sort, min, ...change }
    const out = new URLSearchParams()
    if (next.q) out.set('q', next.q)
    if (next.ordem !== 'recent') out.set('ordem', next.ordem)
    if (next.min) out.set('min', String(next.min))
    if (next.p) out.set('p', String(next.p))
    const s = out.toString()
    return s ? `/batalhas?${s}` : '/batalhas'
  }

  return (
    <main className="wrap page">
      <header className="list-head">
        <h1>Batalhas</h1>
        <p className="muted">
          {total.toLocaleString('pt-BR')} {total === 1 ? 'batalha' : 'batalhas'}
          {q ? ` com "${q}"` : ''}
          {min ? ` de ${min}+ jogadores` : ''} · conferidas no killboard oficial do Albion
          <Tip text={LISTED_TIP} below />
        </p>
      </header>
      <div className="window">
        <div className="window-bar list-bar">
          <form className="window-search" action="/batalhas">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m15.5 15.5 5 5" />
            </svg>
            <input name="q" type="search" defaultValue={q} placeholder="Guilda, aliança ou jogador" aria-label="Buscar batalhas" />
            {sort !== 'recent' ? <input type="hidden" name="ordem" value={sort} /> : null}
            {min ? <input type="hidden" name="min" value={min} /> : null}
          </form>
          <nav className="seg" aria-label="Tamanho" title="Só batalhas com pelo menos este número de jogadores (dos dois lados)">
            {SIZES.map((n) => (
              <Link key={n} href={link({ min: n })} className={n === min ? 'on' : undefined}>
                {n ? `${n}+` : 'Todas'}
              </Link>
            ))}
          </nav>
          <nav className="seg" aria-label="Ordem">
            {SORTS.map(([s, label]) => (
              <Link key={s} href={link({ ordem: s })} className={s === sort ? 'on' : undefined}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
        {battles.length ? (
          <>
            <BattleHeader />
            {sort === 'recent' ? (
              <BattleDays battles={battles} />
            ) : (
              <ol className="blist">
                {battles.map((b, i) => (
                  <BattleItem key={b.id} b={b} index={i} />
                ))}
              </ol>
            )}
          </>
        ) : (
          <div className="empty">
            <b>Nenhuma batalha encontrada</b>
            <p>
              {q || min ? 'Tente outro nome ou tire o filtro de tamanho.' : 'Elas aparecem aqui quando alguém grava uma luta com o app.'}
            </p>
            {q || min ? (
              <Link className="btn btn-dark btn-s" href="/batalhas">
                Limpar filtros
              </Link>
            ) : null}
          </div>
        )}
        {pages > 1 ? (
          <nav className="pager" aria-label="Páginas">
            {page > 0 ? <Link href={link({ p: page - 1 })}>← Anterior</Link> : <span />}
            <span className="mono muted">
              {page + 1} / {pages}
            </span>
            {more ? <Link href={link({ p: page + 1 })}>Próxima →</Link> : <span />}
          </nav>
        ) : null}
      </div>
    </main>
  )
}
