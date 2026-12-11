import { LOCALE } from '@ang/i18n'
import type { Metadata } from 'next'
import Link from 'next/link'
import { PickBar, PickToggle } from '../../components/multi-pick'
import { LISTED_TIP, LISTED_VARS, Tip } from '../../components/tip'
import { BattleDays, BattleHeader, BattleItem } from '../../components/visual'
import { type BattleSort, listBattles } from '../../lib/battles'
import { i18n } from '../../lib/i18n'
import { siteMetadata } from '../../lib/site-preview'

export const dynamic = 'force-dynamic'
/**
 * The list's link preview (lib/site-preview.ts): the whole list, never a search's text (a preview must not say
 * what a link's author typed); a search or a later page is not indexed.
 */
export async function generateMetadata({ searchParams }: { searchParams: Promise<Params & { lang?: string }> }): Promise<Metadata> {
  const { q, p, lang } = await searchParams
  const meta = await siteMetadata('batalhas', lang)
  return q || p ? { ...meta, robots: { index: false } } : meta
}

const PAGE = 30
const SORTS: [BattleSort, string][] = [
  ['recent', 'Recentes'],
  ['players', 'Maiores'],
  ['kills', 'Mais mortes'],
  ['duration', 'Mais longas'],
]
const SIZES = [0, 20, 40, 80]

type Params = { q?: string; p?: string; ordem?: string; min?: string }

/** Every public battle: search, size and order, a page at a time, newest grouped by day. */
export default async function Batalhas({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const { lang, t } = await i18n()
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
        <h1>{t('Batalhas')}</h1>
        <p className="muted">
          {total.toLocaleString(LOCALE[lang])} {total === 1 ? t('batalha') : t('batalhas')}
          {q ? t(' com "{q}"', { q }) : ''}
          {min ? t(' de {n}+ jogadores', { n: min }) : ''} · {t('conferidas no killboard oficial do Albion')}
          <Tip text={t(LISTED_TIP, LISTED_VARS)} below />
        </p>
      </header>
      <div className="window">
        <div className="window-bar list-bar">
          <form className="window-search" action="/batalhas">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m15.5 15.5 5 5" />
            </svg>
            <input
              name="q"
              type="search"
              defaultValue={q}
              placeholder={t('Guilda, aliança ou jogador')}
              aria-label={t('Buscar batalhas')}
            />
            {sort !== 'recent' ? <input type="hidden" name="ordem" value={sort} /> : null}
            {min ? <input type="hidden" name="min" value={min} /> : null}
          </form>
          <nav className="seg" aria-label={t('Tamanho')} title={t('Só batalhas com pelo menos este número de jogadores (dos dois lados)')}>
            {SIZES.map((n) => (
              <Link key={n} href={link({ min: n })} className={n === min ? 'on' : undefined}>
                {n ? `${n}+` : t('Todas')}
              </Link>
            ))}
          </nav>
          <nav className="seg" aria-label={t('Ordem')}>
            {SORTS.map(([s, label]) => (
              <Link key={s} href={link({ ordem: s })} className={s === sort ? 'on' : undefined}>
                {t(label)}
              </Link>
            ))}
          </nav>
          <PickToggle lang={lang} />
        </div>
        {battles.length ? (
          <>
            <BattleHeader lang={lang} sort={sort} sortHref={(ordem) => link({ ordem })} />
            {sort === 'recent' ? (
              <BattleDays battles={battles} pickable lang={lang} />
            ) : (
              <ol className="blist">
                {battles.map((b, i) => (
                  <BattleItem key={b.id} b={b} index={i} pickable lang={lang} />
                ))}
              </ol>
            )}
          </>
        ) : (
          <div className="empty">
            <b>{t('Nenhuma batalha encontrada')}</b>
            <p>
              {q || min
                ? t('Tente outro nome ou tire o filtro de tamanho.')
                : t('Elas aparecem aqui quando alguém grava uma luta com o app.')}
            </p>
            {q || min ? (
              <Link className="btn btn-dark btn-s" href="/batalhas">
                {t('Limpar filtros')}
              </Link>
            ) : null}
          </div>
        )}
        {pages > 1 ? (
          <nav className="pager" aria-label={t('Páginas')}>
            {page > 0 ? <Link href={link({ p: page - 1 })}>{t('← Anterior')}</Link> : <span />}
            <span className="mono muted">
              {page + 1} / {pages}
            </span>
            {more ? <Link href={link({ p: page + 1 })}>{t('Próxima →')}</Link> : <span />}
          </nav>
        ) : null}
      </div>
      <PickBar lang={lang} />
    </main>
  )
}
