// Pieces of a report on the home, live: the same panels the report draws (the drop skill by skill and its
// aims, the engage ally by ally, the fight's rhythm, who was in it, a player's page, a brawl), from real
// fights with invented player names (lib/home-demo.ts). Hover works as in the report, and each plays once in
// view (InView); server-rendered, their words the report's own (its status labels, the game's names).

import { FOLLOW_UP_MS } from '@ang/analysis'
import { type Lang, LOCALE, localizeText, type translator } from '@ang/i18n'
import { attackStatusOf, englishItem, statusOf } from '@ang/report'
import type { CSSProperties, ReactNode } from 'react'
import { englishNames } from '../lib/game-names'
import { BRAWL, DEFENSE, DEMO_GUILDS, DROP, MULTI_FIGHTS, NO_DATA_PLAYER, PLAYER, RHYTHM, SPELL_NAMES, VERSUS } from '../lib/home-demo'
import { BrawlField } from './brawl-field'
import { InView } from './in-view'

type T = ReturnType<typeof translator>
type Ctx = { t: T; lang: Lang }
const css = (vars: Record<string, string | number>) => vars as CSSProperties
const RENDER = 'https://render.albiononline.com/v1/'

/** A skill's name in the reader's language: the report's Portuguese, the game's English. */
const spellName = (id: string, lang: Lang) => (lang === 'en' ? englishNames().spells[id] : null) ?? SPELL_NAMES[id] ?? id
/** A weapon's name in the reader's language (the report's, tier included in English). */
const weaponName = (id: string, pt: string, lang: Lang) => (lang === 'en' ? englishItem(id, englishNames().items) : null) ?? pt

function Icon({ kind, id, size, title }: { kind: 'item' | 'spell'; id: string; size: number; title?: string }) {
  if (!id) return null
  return (
    // biome-ignore lint/performance/noImgElement: the game's own icons, as the report shows them
    <img
      className="rx-icon"
      src={`${RENDER}${kind}/${encodeURIComponent(id)}.png?size=${size * 2}`}
      width={size}
      height={size}
      alt=""
      title={title}
      loading="lazy"
      decoding="async"
    />
  )
}

/** The report's tones, as the home's classes. */
const TONE: Record<string, string> = { good: 'good', warn: 'warn', bad: 'bad', neutral: 'muted', accent: 'good' }

/** Hovering a row lights its mark (and the other way round): one rule per row of the piece. */
function Linked({ scope, count }: { scope: string; count: number }) {
  const rules = Array.from({ length: count }, (_, i) => `.${scope}:has([data-i="${i + 1}"]:hover) [data-i="${i + 1}"]{--lit:1}`).join('')
  // biome-ignore lint/security/noDangerouslySetInnerHtml: static rules built from numbers only
  return <style dangerouslySetInnerHTML={{ __html: rules }} />
}

/** A phase's line, as the report's list of drops and defenses shows it. */
function PhaseLine({ kind, label, at, children }: { kind: string; label: string; at: string; children: ReactNode }) {
  return (
    <div className={`rx-phase rx-${kind}`}>
      <span className="rx-kind">{label}</span>
      <b className="rx-at">{at}</b>
      {children}
    </div>
  )
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rx-tile">
      <span>{label}</span>
      <b className={tone ? `t-${tone}` : undefined}>{value}</b>
      {sub ? <small>{sub}</small> : null}
    </div>
  )
}

/** A time axis under the track, each tick where its time falls ("-1,0 s"). */
function Axis({ ticks, at, lang }: { ticks: number[]; at: (ms: number) => string; lang: Lang }) {
  return (
    <div className="rx-axis">
      {ticks.map((ms) => (
        <span key={ms} style={{ left: at(ms) }}>
          {`${(ms / 1000).toLocaleString(LOCALE[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`}
        </span>
      ))}
    </div>
  )
}

/** A chart's time scale: from a little before its first mark to a little after its last, whole seconds. */
function scale(times: number[]) {
  const from = Math.floor((Math.min(0, ...times) - 300) / 1000) * 1000
  const to = Math.ceil((Math.max(...times) + 300) / 1000) * 1000
  const at = (ms: number) => `${((ms - from) / (to - from)) * 100}%`
  // a tick a second, or every two on a longer window
  const step = to - from > 6000 ? 2000 : 1000
  const ticks: number[] = []
  for (let ms = from; ms <= to; ms += step) ticks.push(ms)
  /** Where a time falls, 0–1 (the engage's marks come in as the sweep passes them). */
  const f = (ms: number) => (ms - from) / (to - from)
  return { at, f, ticks, zero: f(0) }
}

const signed = (ms: number, lang: Lang) =>
  `${ms > 0 ? '+' : ''}${(ms / 1000).toLocaleString(LOCALE[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`

/** Our drop: the skill-by-skill cascade from its first skill, and where each one landed on the zone's map. */
export function DropDemo({ t, lang }: Ctx) {
  const skills = DROP.skills
  const x = scale(skills.flatMap((s) => [s.castMs, s.landMs]).filter((v): v is number => v != null))
  return (
    <InView className="rx rx-drop">
      <Linked scope="rx-drop" count={skills.length} />
      <PhaseLine kind="attack" label={t('Ataque')} at={DROP.at}>
        {DROP.confirmed ? <span className="rx-seal">{t('Confirmado')}</span> : null}
        <span>{t('acertamos {n}', { n: DROP.hit })}</span>
      </PhaseLine>
      <div className="rx-tiles">
        <Tile label={t('Inimigos atingidos')} value={String(DROP.hit)} />
        <Tile label={t('Dano')} value={DROP.damage.toLocaleString(LOCALE[lang])} />
        <Tile
          label={t('Em {s} s', { s: FOLLOW_UP_MS / 1000 })}
          value={t('{n} abates', { n: DROP.kills })}
          tone={DROP.kills ? 'good' : undefined}
        />
      </div>
      <div className="rx-split">
        <div className="rx-panel">
          <h4>{t('O drop, skill a skill')}</h4>
          <div className="rx-chart" style={css({ '--zero': x.zero })}>
            <i className="rx-zero">
              <span>{t('1ª skill')}</span>
            </i>
            {skills.map((s, i) => {
              const status = attackStatusOf(s.status, { outlier: s.off })
              const tone = TONE[status.tone] ?? 'muted'
              return (
                <div key={s.name} className="rx-row" data-i={i + 1} style={css({ '--d': i })}>
                  <span className="rx-who">
                    <Icon kind="item" id={s.weaponId} size={18} />
                    {s.name}
                  </span>
                  <span className="rx-track">
                    {s.castMs != null ? <i className="rx-cast" style={{ left: x.at(s.castMs) }} /> : null}
                    {s.castMs != null && s.landMs != null ? (
                      <i className="rx-trail" style={{ left: x.at(s.castMs), width: `calc(${x.at(s.landMs)} - ${x.at(s.castMs)})` }} />
                    ) : null}
                    {s.landMs != null || s.castMs != null ? (
                      <i className={`rx-dot tone-${tone}`} style={{ left: x.at(s.landMs ?? s.castMs ?? 0) }}>
                        <Icon kind="spell" id={s.spell} size={16} title={spellName(s.spell, lang)} />
                      </i>
                    ) : null}
                  </span>
                  <span className={`rx-chip tone-${tone}`}>{t(status.label)}</span>
                </div>
              )
            })}
            <Axis ticks={x.ticks} at={x.at} lang={lang} />
          </div>
        </div>
        <div className="rx-panel rx-map-panel">
          <h4>{t('Miras e inimigos')}</h4>
          <div
            className="rx-map"
            style={css({
              backgroundImage: `url(/mapas/${DROP.zone})`,
              backgroundSize: `${DROP.map.size}%`,
              backgroundPosition: `${DROP.map.x}% ${DROP.map.y}%`,
            })}
          >
            <svg viewBox="0 0 100 100" aria-label={t('Onde cada skill caiu sobre o mapa real da zona')}>
              {DROP.enemies.map(([ex, ey], i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the drop's enemies, fixed (two can share a spot)
                <circle key={i} className="rx-enemy" cx={ex} cy={ey} r={1.6} />
              ))}
              {skills.map((s, i) =>
                s.aim ? (
                  <g key={s.name} className="rx-aim" data-i={i + 1} style={css({ '--d': i })}>
                    <circle cx={s.aim[0]} cy={s.aim[1]} r={6} />
                    <text x={s.aim[0]} y={s.aim[1] + 1.2}>
                      {i + 1}
                    </text>
                  </g>
                ) : null,
              )}
            </svg>
          </div>
          <p className="rx-note">{t('Passe o mouse num jogador: a skill dele acende no mapa.')}</p>
        </div>
      </div>
    </InView>
  )
}

/** An enemy engage: their skills, who of ours got hit, what each used, and who of the defensive jobs answered, when. */
export function DefenseDemo({ t, lang }: Ctx) {
  // the engage's window, as the report cuts it: its hits and a little after (a use much later shows in the list)
  const hits = [...DEFENSE.enemySkills.map((s) => s.ms), ...DEFENSE.allies.flatMap((a) => a.hits)]
  const end = Math.max(...hits) + 2000
  const allies = DEFENSE.allies.map((a) => ({ ...a, used: a.used.filter((u) => u.ms <= end) }))
  const x = scale([...hits, ...allies.flatMap((a) => a.used.map((u) => u.ms))])
  return (
    <InView className="rx rx-def">
      <Linked scope="rx-def" count={allies.length} />
      <PhaseLine kind="defense" label={t('Defesa')} at={DEFENSE.at}>
        <span>{t('{n} inimigos acertaram {m} aliados', { n: DEFENSE.enemies, m: DEFENSE.hitAllies })}</span>
        <span className="rx-dim">· {DEFENSE.enemyGuild}</span>
      </PhaseLine>
      <div className="rx-split rx-split-def">
        <div className="rx-panel">
          <h4>{t('O engage, aliado a aliado')}</h4>
          <div className="rx-chart rx-chart-def" style={css({ '--zero': x.zero })}>
            <i className="rx-zero">
              <span>{t('Engage')}</span>
            </i>
            <i className="rx-sweep" />
            <div className="rx-row rx-enemies">
              <span className="rx-who">{t('Inimigos')}</span>
              <span className="rx-track">
                {DEFENSE.enemySkills.map((s) => (
                  <i key={`${s.spell}-${s.ms}`} className="rx-foe" style={css({ left: x.at(s.ms), '--p': x.f(s.ms) })}>
                    <Icon kind="spell" id={s.spell} size={18} title={spellName(s.spell, lang)} />
                  </i>
                ))}
              </span>
            </div>
            {allies.map((a, i) => (
              <div key={a.name} className="rx-row" data-i={i + 1}>
                <span className="rx-who">
                  <Icon kind="item" id={a.weaponId} size={18} />
                  {a.name}
                </span>
                <span className="rx-track">
                  {a.hits.map((ms) => (
                    <i key={ms} className="rx-tri" style={css({ left: x.at(ms), '--p': x.f(ms) })} />
                  ))}
                  {a.used.map((u) => (
                    <i key={`${u.spell}-${u.ms}`} className="rx-used" style={css({ left: x.at(u.ms), '--p': x.f(u.ms) })}>
                      <Icon kind="spell" id={u.spell} size={16} title={spellName(u.spell, lang)} />
                    </i>
                  ))}
                  {a.died ? <b className="rx-death">✕</b> : null}
                </span>
              </div>
            ))}
            <Axis ticks={x.ticks} at={x.at} lang={lang} />
          </div>
        </div>
        <div className="rx-panel">
          <h4>{t('Reagiram (função defensiva)')}</h4>
          <div className="rx-react">
            {DEFENSE.groups.map((g) => (
              <div key={g.label} className="rx-react-group">
                <div className="rx-react-head">
                  <b>◆ {localizeText(lang, g.label)}</b>
                  <span className={g.onTime >= g.expected ? 't-good' : 't-bad'}>{t('{n} de {m}', { n: g.onTime, m: g.expected })}</span>
                </div>
                {g.players.map((r) => {
                  const status = statusOf(r.status)
                  return (
                    <div key={`${r.name}-${r.spell}`} className="rx-react-row">
                      <Icon kind="spell" id={r.spell} size={18} />
                      <span className="rx-react-who">
                        <b>{r.name}</b>
                        <small>{spellName(r.spell, lang)}</small>
                      </span>
                      <span className="rx-ms">{r.ms != null ? signed(r.ms, lang) : ''}</span>
                      <span className={`rx-chip tone-${TONE[status.tone] ?? 'muted'}`}>{t(status.label)}</span>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
          <div className="rx-tiles rx-tiles-2">
            <Tile label={t('Dano recebido')} value={DEFENSE.taken.toLocaleString(LOCALE[lang])} />
            <Tile label={t('Aliados atingidos')} value={String(DEFENSE.hitAllies)} sub={DEFENSE.died ? undefined : t('ninguém morreu')} />
          </div>
        </div>
      </div>
    </InView>
  )
}

const KIND_LABEL: Record<string, string> = { attack: 'ataque', defense: 'defesa', counter: 'contra-drop', trade: 'troca' }
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** The fight's rhythm: damage dealt up, taken down, every 5 s, with its phases and kills. */
export function RhythmDemo({ t, lang }: Ctx) {
  const max = Math.max(...RHYTHM.dealt, ...RHYTHM.taken)
  const bins = RHYTHM.dealt.length
  const k = (v: number) => `${v.toLocaleString(LOCALE[lang], { maximumFractionDigits: 1 })}k`
  return (
    <InView className="rx rx-rhythm">
      <div className="rx-panel">
        <h4>{t('Ritmo da luta')}</h4>
        <div className="rx-bars" style={css({ '--bins': bins })}>
          {RHYTHM.phases.map(([from, to, kind], i) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: the fight's phases, in order
              key={i}
              className={`rx-band k-${kind}`}
              style={{ left: `${(from / bins) * 100}%`, width: `${((to - from + 1) / bins) * 100}%` }}
              title={t(KIND_LABEL[kind] ?? kind)}
            />
          ))}
          {RHYTHM.dealt.map((d, i) => {
            const taken = RHYTHM.taken[i] ?? 0
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: one bar per 5 s, fixed
              <span key={i} className="rx-bin" style={css({ '--up': d / max, '--down': taken / max, '--d': i })}>
                <i className="up" />
                <i className="down" />
                {(RHYTHM.kills as readonly number[]).includes(i) ? <b className="rx-kill" /> : null}
                {(RHYTHM.deaths as readonly number[]).includes(i) ? <b className="rx-death">✕</b> : null}
                <em>
                  {clock(RHYTHM.startS + i * RHYTHM.bucket)} · {t('causado')} {k(d)} · {t('recebido')} {k(taken)}
                </em>
              </span>
            )
          })}
        </div>
        <div className="rx-axis-time">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <span key={f}>{clock(RHYTHM.startS + Math.round(f * (bins - 1)) * RHYTHM.bucket)}</span>
          ))}
        </div>
        <dl className="rx-legend">
          <div>
            <i className="sw up" /> <dt>{t('dano causado')}</dt>
          </div>
          <div>
            <i className="sw down" /> <dt>{t('dano recebido')}</dt>
          </div>
          <div>
            <i className="rx-kill" /> <dt>{t('inimigo abatido')}</dt>
          </div>
          <div>
            <b className="rx-death">✕</b> <dt>{t('aliado morto')}</dt>
          </div>
        </dl>
      </div>
    </InView>
  )
}

/** Who was in it, guild by guild on each side: kills and deaths, damage, healing, CC. */
export function VersusDemo({ t, lang }: Ctx) {
  const top = Math.max(...VERSUS.map((v) => v.damage))
  const k = (v: number) => `${v.toLocaleString(LOCALE[lang], { maximumFractionDigits: 1 })}k`
  return (
    <InView className="rx rx-versus">
      <div className="rx-panel">
        <h4>{t('Quem estava na luta')}</h4>
        <table>
          <thead>
            <tr>
              <th>{t('Aliança / guilda')}</th>
              <th>{t('Jogadores')}</th>
              <th>{t('Abates / mortes')}</th>
              <th className="wide">{t('Dano')}</th>
              <th>{t('Cura')}</th>
              <th>CC</th>
            </tr>
          </thead>
          <tbody>
            {VERSUS.map((v, i) => (
              <tr key={v.name} className={v.side} style={css({ '--d': i })}>
                <td>
                  <i className="rx-side" /> {v.name}
                </td>
                <td>{v.players}</td>
                <td>
                  <span className="t-good">{v.kills}</span> / <span className="t-bad">{v.deaths}</span>
                </td>
                <td className="wide">
                  <span className="rx-meter" style={css({ '--w': v.damage / top })} />
                  {k(v.damage)}
                </td>
                <td>{k(v.healing)}</td>
                <td>{v.cc} s</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </InView>
  )
}

/** A player's page: their numbers against the guild's, what went well and what to watch, by tab. */
export function PlayerDemo({ t, lang }: Ctx) {
  const n = (v: number) => v.toLocaleString(LOCALE[lang])
  const kNum = (v: number) => `${(v / 1000).toLocaleString(LOCALE[lang], { maximumFractionDigits: 1 })}k`
  // the notes the analysis wrote for them, by tone, as the player's page splits them
  const notes = (tones: string[]) => PLAYER.notes.filter((x) => tones.includes(x.tone)).map((x) => localizeText(lang, x.text))
  const tabs: [string, string, string[]][] = [
    ['atencao', t('Pontos de atenção'), notes(['warn', 'bad'])],
    ['fortes', t('Pontos fortes'), notes(['good'])],
    ['contexto', t('Contexto'), notes(['info'])],
  ]
  return (
    <InView className="rx rx-player">
      <div className="rx-panel rx-pb-head">
        <span className="rx-eyebrow">{t('Dados individuais do jogador nesta batalha')}</span>
        <div className="rx-pb-who">
          <Icon kind="item" id={PLAYER.weaponId} size={48} />
          <div>
            <b>{PLAYER.name}</b>
            <small>{weaponName(PLAYER.weaponId, PLAYER.weapon, lang)}</small>
          </div>
          <span className="rx-pill">{t(PLAYER.role)}</span>
          <span className="rx-pill">{PLAYER.guild}</span>
        </div>
      </div>
      <div className="rx-pb-body">
        <div className="rx-panel rx-tabs">
          {tabs.map(([id, label], i) => (
            <input key={id} type="radio" name="rx-pb-tab" id={`rx-pb-${id}`} defaultChecked={i === 1} aria-label={label} />
          ))}
          <div className="rx-tablist">
            {tabs.map(([id, label, items]) => (
              <label key={id} htmlFor={`rx-pb-${id}`}>
                {label} <span>{items.length}</span>
              </label>
            ))}
          </div>
          {tabs.map(([id, , items]) => (
            <ul key={id} className={`rx-tab rx-tab-${id}`}>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ))}
        </div>
        <div className="rx-pb-tiles">
          <div className="rx-tile">
            <span>{t('Dano')}</span>
            <b>{kNum(PLAYER.damage)}</b>
            <small>{`${kNum(PLAYER.perMin)}/min`}</small>
            <em className={PLAYER.perMin >= PLAYER.guildPerMin ? 't-good' : 't-bad'}>
              {PLAYER.perMin >= PLAYER.guildPerMin
                ? `▲ ${t('acima da média dos DPS da guilda {x}', { x: `${kNum(PLAYER.guildPerMin)}/min` })}`
                : `▼ ${t('abaixo da média dos DPS da guilda {x}', { x: `${kNum(PLAYER.guildPerMin)}/min` })}`}
            </em>
          </div>
          <div className="rx-tile hl">
            <span>{t('Dano por drop')}</span>
            <b className="t-good">{n(PLAYER.perDrop)}</b>
            <small>{t('{n} inimigos/drop', { n: PLAYER.targets.toLocaleString(LOCALE[lang]) })}</small>
            <em className={PLAYER.perDrop >= PLAYER.peerPerDrop ? 't-good' : 't-bad'}>
              {PLAYER.perDrop >= PLAYER.peerPerDrop
                ? `▲ ${t('acima da mediana dos DPS aliados {x}', { x: n(PLAYER.peerPerDrop) })}`
                : `▼ ${t('abaixo da mediana dos DPS aliados {x}', { x: n(PLAYER.peerPerDrop) })}`}
            </em>
          </div>
        </div>
      </div>
    </InView>
  )
}

/** A fight without the count: our damage against their healing, and the control on each side. */
export function BrawlDemo({ t, lang }: Ctx) {
  return (
    <InView className="rx rx-brawl">
      <BrawlField />
      <div className="rx-brawl-ratio">
        <span>{t('Dano × cura deles')}</span>
        <b>{`${BRAWL.ratio.toLocaleString(LOCALE[lang])}×`}</b>
        <small>{BRAWL.zone}</small>
      </div>
      <div className="rx-brawl-rows">
        <span />
        <b>{t('Nós')}</b>
        <span />
        <b>{t('Eles')}</b>
        {BRAWL.rows.map((r, i) => {
          const top = Math.max(r.ours, r.theirs, 1)
          return (
            <div key={r.label} className="rx-brawl-row" style={css({ '--o': r.ours / top, '--e': r.theirs / top, '--d': i })}>
              <span>{t(r.label)}</span>
              <b className="t-blue">{`${r.ours}${r.unit}`}</b>
              <i />
              <b className="t-orange">{`${r.theirs}${r.unit}`}</b>
            </div>
          )
        })}
      </div>
    </InView>
  )
}

/**
 * The small cards' pieces, by the card (lib/site-copy.ts HOME_MORE, after the brawl): that night's fights read
 * as one, the AI asked about the fight, each side's reading, the killboard's seal, what no recorder saw.
 */
export function MoreDemo({ i, t }: { i: number; t: T }) {
  if (i === 1)
    return (
      <InView className="rx rx-mini rx-multi">
        {MULTI_FIGHTS.map((x, n) => (
          <span key={x} style={css({ '--d': n })}>
            <i /> {x}
          </span>
        ))}
        <b>{t('{n} lutas juntas', { n: MULTI_FIGHTS.length })}</b>
      </InView>
    )
  if (i === 2) {
    // the answer the report's data gives: who was late, who used it and missed, how many do not count
    const named = (st: string) => DROP.skills.filter((s) => s.status === st).map((s) => s.name)
    const late = named('late')
    const unused = named('notUsed')
    return (
      <div className="rx rx-mini rx-ai">
        <p className="q">{t('Quem atrasou no drop das {at}?', { at: DROP.at.slice(0, 5) })}</p>
        <p className="a">
          {t('{names} atrasaram.', { names: late.join(t(' e ')) })}{' '}
          {unused.length ? t('{names} não usou, com a skill pronta.', { names: unused.join(t(' e ')) }) : null}
        </p>
      </div>
    )
  }
  if (i === 3)
    return (
      <div className="rx rx-mini rx-sides">
        <input type="radio" name="rx-side" id="rx-side-a" defaultChecked aria-label={DEMO_GUILDS.ours} />
        <input type="radio" name="rx-side" id="rx-side-b" aria-label={DEMO_GUILDS.theirs} />
        <span>{t('Ver pelo lado de')}</span>
        <label htmlFor="rx-side-a">{DEMO_GUILDS.ours}</label>
        <label htmlFor="rx-side-b">{DEMO_GUILDS.theirs}</label>
      </div>
    )
  if (i === 4)
    return (
      <div className="rx rx-mini">
        <span className="rx-chip tone-good rx-seal-ok">✓ {t('Confirmada no killboard')}</span>
      </div>
    )
  if (i === 5)
    return (
      <div className="rx rx-mini rx-nodata">
        <b>{NO_DATA_PLAYER.name}</b>
        <span className="rx-chip tone-muted">{t(statusOf(NO_DATA_PLAYER.status).label)}</span>
        <small>{t('sem dado neste drop (fora da visão de quem gravava): não conta contra ele')}</small>
      </div>
    )
  return null
}
