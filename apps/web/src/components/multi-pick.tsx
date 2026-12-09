'use client'

// Picking battles on the list to read them together (/batalhas/multi): a selection mode, a check over each
// row, "the whole day" on each day's title and a bar with the count and the link. The selection lives in
// the tab (sessionStorage): it survives searching, sorting and changing pages.

import { type Lang, translator } from '@ang/i18n/web'
import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import { MULTI_MAX, multiPath } from '../lib/multi'

interface Picked {
  on: boolean
  ids: string[]
}

const KEY = 'ang-multi'
const EMPTY: Picked = { on: false, ids: [] }
let state: Picked | null = null
const listeners = new Set<() => void>()

function load(): Picked {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Picked | null
    if (raw && Array.isArray(raw.ids)) return { on: !!raw.on, ids: raw.ids.filter((x) => typeof x === 'string').slice(0, MULTI_MAX) }
  } catch {
    // storage blocked or a bad value: start empty
  }
  return EMPTY
}

/** A change to the latest selection (two quick clicks each see the other's). */
function update(change: (p: Picked) => Picked) {
  const next = change(state ?? load())
  state = next
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // kept for this page only
  }
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const usePicked = () =>
  useSyncExternalStore(
    subscribe,
    () => (state ??= load()),
    () => EMPTY,
  )

const toggle = (p: Picked, id: string): Picked =>
  p.ids.includes(id) ? { ...p, ids: p.ids.filter((x) => x !== id) } : p.ids.length < MULTI_MAX ? { ...p, ids: [...p.ids, id] } : p

/** The list bar's switch into (and out of) picking. */
export function PickToggle({ lang = 'pt' }: { lang?: Lang }) {
  const t = translator(lang)
  const p = usePicked()
  return (
    <button
      type="button"
      className={`btn btn-s ${p.on ? 'btn-light' : 'btn-ghost'} pick-toggle`}
      aria-pressed={p.on}
      onClick={() => update((x) => ({ ...x, on: !x.on }))}
      title={t('Escolha várias lutas para ler como uma só')}
    >
      {p.on ? t('Concluir seleção') : t('Juntar lutas')}
    </button>
  )
}

/** One row's check, over the whole row while picking. */
export function PickRow({ id, lang = 'pt' }: { id: string; lang?: Lang }) {
  const t = translator(lang)
  const p = usePicked()
  if (!p.on) return null
  const picked = p.ids.includes(id)
  const full = !picked && p.ids.length >= MULTI_MAX
  return (
    <button
      type="button"
      className={`pick-row${picked ? ' on' : ''}`}
      aria-pressed={picked}
      disabled={full}
      aria-label={picked ? t('Tirar esta luta da seleção') : t('Selecionar esta luta')}
      title={full ? t('No máximo {n} lutas', { n: MULTI_MAX }) : undefined}
      onClick={() => update((x) => toggle(x, id))}
    >
      <span className="pick-box" aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </span>
    </button>
  )
}

/** A day's battles at once (up to the limit). */
export function PickDay({ ids, lang = 'pt' }: { ids: string[]; lang?: Lang }) {
  const t = translator(lang)
  const p = usePicked()
  if (!p.on) return null
  const all = ids.every((id) => p.ids.includes(id))
  const room = MULTI_MAX - p.ids.length
  return (
    <button
      type="button"
      className="pick-day"
      disabled={!all && room <= 0}
      onClick={() =>
        update((x) =>
          all
            ? { ...x, ids: x.ids.filter((id) => !ids.includes(id)) }
            : { ...x, ids: [...x.ids, ...ids.filter((id) => !x.ids.includes(id)).slice(0, MULTI_MAX - x.ids.length)] },
        )
      }
    >
      {all ? t('Tirar o dia') : t('Selecionar o dia')}
    </button>
  )
}

/** The selection's bar: how many, clear, and the view of them together. */
export function PickBar({ lang = 'pt' }: { lang?: Lang }) {
  const t = translator(lang)
  const p = usePicked()
  if (!p.on && !p.ids.length) return null
  const n = p.ids.length
  return (
    <section className="pick-bar" aria-label={t('Lutas selecionadas')}>
      <span>
        <b>{n}</b> {n === 1 ? t('luta selecionada') : t('lutas selecionadas')}
        <small> · {t('máx. {n}', { n: MULTI_MAX })}</small>
      </span>
      {n ? (
        <button type="button" className="btn btn-s btn-ghost" onClick={() => update((x) => ({ ...x, ids: [] }))}>
          {t('Limpar')}
        </button>
      ) : null}
      {n >= 2 ? (
        <Link className="btn btn-s btn-primary" href={multiPath(p.ids)}>
          {t('Ver relatório juntas')} →
        </Link>
      ) : (
        <span className="pick-hint">{t('Escolha 2 ou mais lutas')}</span>
      )}
    </section>
  )
}
