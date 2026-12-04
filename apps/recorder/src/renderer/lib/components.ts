// Building blocks shared by the views. Every interactive element carries data-act (handled in actions.ts).

import { lang, t } from '../../shared/i18n'
import { data, esc } from './html'
import { type IconName, icon } from './icons'

type Variant = 'primary' | 'ghost' | 'subtle' | 'danger' | 'link'

export interface ButtonOptions {
  act: string
  label: string
  variant?: Variant
  icon?: IconName
  small?: boolean
  disabled?: boolean
  title?: string
  attrs?: Record<string, string | number | null | undefined>
}

/**
 * Buttons waiting for a second click ("Confirmar?"), by action and its data, until when. Kept here and
 * not on the element: the window is re-rendered many times a second and would reset it.
 */
export const armed = new Map<string, number>()
export const armKey = (act: string, values: unknown[]) =>
  `${act}|${values
    .filter((v) => v != null)
    .map(String)
    .sort()
    .join(',')}`

export function button(o: ButtonOptions): string {
  const on = (armed.get(armKey(o.act, Object.values(o.attrs ?? {}))) ?? 0) > Date.now()
  const cls = ['btn', `btn-${o.variant ?? 'ghost'}`, o.small ? 'btn-s' : '', on ? 'armed' : ''].filter(Boolean).join(' ')
  return `<button type="button" class="${cls}" data-act="${esc(o.act)}"${data(o.attrs ?? {})}${o.disabled ? ' disabled' : ''}${
    o.title ? ` title="${esc(o.title)}"` : ''
  }>${o.icon ? icon(o.icon, o.small ? 15 : 17) : ''}<span>${esc(on ? t('Confirmar?') : o.label)}</span></button>`
}

/**
 * The app's language: PT | EN (saved in the settings, the tray follows). In the rail (stacked) and on
 * the screens that cover it (the first-run checkup, the required update): row.
 */
export function langSwitch(layout: 'stack' | 'row' = 'stack'): string {
  const now = lang()
  const opt = (l: 'pt' | 'en', label: string) =>
    `<button type="button" class="lang-opt${now === l ? ' on' : ''}" data-act="lang" data-lang="${l}" aria-pressed="${now === l}">${label}</button>`
  return `<div class="lang-switch${layout === 'row' ? ' row' : ''}" role="group" aria-label="${t('Idioma')}" title="${t('Idioma')}">${opt('pt', 'PT')}${opt('en', 'EN')}</div>`
}

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'neutral' | 'primary'

export function pill(label: string, tone: Tone = 'neutral', dot = false): string {
  return `<span class="pill tone-${tone}">${dot ? '<span class="dot"></span>' : ''}${esc(label)}</span>`
}

export function card(body: string, opts: { cls?: string; title?: string; eyebrow?: string; aside?: string } = {}): string {
  const head =
    opts.title || opts.eyebrow || opts.aside
      ? `<header class="card-head"><div>${opts.eyebrow ? `<p class="eyebrow">${esc(opts.eyebrow)}</p>` : ''}${
          opts.title ? `<h2>${opts.title}</h2>` : ''
        }</div>${opts.aside ?? ''}</header>`
      : ''
  return `<section class="card ${opts.cls ?? ''}">${head}${body}</section>`
}

export function hint(text: string, tone: 'muted' | 'warn' | 'bad' = 'muted'): string {
  return `<p class="hint hint-${tone}">${tone === 'muted' ? '' : icon('alert', 14)}<span>${text}</span></p>`
}

export function alert(text: string, tone: 'bad' | 'warn' | 'info' = 'bad'): string {
  return `<div class="alert alert-${tone}" role="alert">${icon(tone === 'info' ? 'bolt' : 'alert', 16)}<span>${esc(text)}</span></div>`
}

export function stat(value: string | number, label: string, tone: Tone = 'neutral'): string {
  return `<div class="stat tone-${tone}"><b>${esc(value)}</b><span>${label}</span></div>`
}

export function facts(rows: [string, string][]): string {
  return `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`
}

export function progress(pct: number): string {
  return `<span class="progress" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></span>`
}

export function emptyState(title: string, text: string, iconName: IconName = 'bolt'): string {
  return `<div class="empty">${icon(iconName, 28)}<h3>${esc(title)}</h3><p>${text}</p></div>`
}
