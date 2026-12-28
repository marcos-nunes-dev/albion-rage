import { describe, expect, it } from 'vitest'
import {
  addPresence,
  type BreakdownPeers,
  dropShare,
  finishBreakdowns,
  PEERS_MIN,
  type PlayerBreakdown,
  perMin,
  presenceShare,
  type SlotBreakdown,
} from '../src'

// a player's breakdown with only what the notes read; each test sets what it is about
function bd(extra: Partial<PlayerBreakdown> = {}): PlayerBreakdown {
  return {
    role: 'Dano',
    guild: 'G',
    source: 'estimate',
    active: [[0, 300]],
    activeS: 300,
    dead: [],
    unseen: [],
    seenShare: 1,
    away: [],
    mounted: [],
    controlled: [],
    slots: [],
    autoAttack: { hits: 0, damage: 0, targets: 0, maxHit: 0, perMin: 0 },
    other: { hits: 0, damage: 0, healing: 0 },
    series: [],
    sliceSeconds: 2,
    totals: { damage: 30_000, healing: 0, overheal: 0, selfHealing: 0, taken: 10_000, ccS: 0, casts: 50, potions: 1, deaths: 0 },
    drops: null,
    engages: { hit: 0, reacted: 0, died: 0 },
    healedEngages: null,
    stops: null,
    dropOutput: null,
    setup: null,
    supportedEngages: null,
    kills: { took: 0, of: 0 },
    frontRank: null,
    average: null,
    deaths: [],
    lowHealth: [],
    quietPhases: { quiet: 0, of: 0 },
    rank: null,
    notes: [],
    ...extra,
  }
}
const slot = (extra: Partial<SlotBreakdown>): SlotBreakdown => ({
  key: 'Q',
  spell: 'SPELL',
  recastS: 5,
  uses: [],
  perMin: 5,
  idle: [],
  idleS: 0,
  held: false,
  situational: false,
  peers: null,
  damage: 1000,
  healing: 0,
  overheal: 0,
  ccS: 0,
  hits: 10,
  targets: 3,
  maxHit: 300,
  ...extra,
})
const peers = (weapons: Record<string, string> = {}): BreakdownPeers => ({
  playersInFight: 40,
  weaponOf: (name) => weapons[name] ?? null,
  weaponLabel: (name) => weapons[name] ?? null,
  spellLabel: (s) => s,
})
const texts = (b: PlayerBreakdown, tone?: string) => b.notes.filter((n) => !tone || n.tone === tone).map((n) => n.text)

describe('a death', () => {
  it('is a fault only when the defensives could have been pressed', () => {
    const all = {
      cc: bd({ dead: [[100, 300]], deaths: [{ t: 100, ready: ['R'], controlled: true, fallS: 6 }] }),
      burst: bd({ dead: [[120, 300]], deaths: [{ t: 120, ready: ['R'], controlled: false, fallS: 1.2 }] }),
      slow: bd({ dead: [[140, 300]], deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8 }] }),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.cc, 'bad')).toEqual([])
    expect(texts(all.cc, 'info').some((x) => x.includes('sob CC'))).toBe(true)
    expect(texts(all.burst, 'bad')).toEqual([])
    expect(texts(all.burst, 'info').some((x) => x.includes('rajada'))).toBe(true)
    expect(texts(all.slow, 'bad')[0]).toContain('caiu de 70% de vida em 8 s')
  })

  // back from cooldown 0.9 s before the death (2026-12-28 audit: "morreu com peito disponível", the chest back 0.92 s
  // by the server, a 500 ms rule of its own): no time to press it, never a fault, said as such
  it('a defensive back under a reaction time before is never "disponível"', () => {
    const all = {
      late: bd({ dead: [[140, 300]], deaths: [{ t: 140, ready: [], justBack: [{ key: 'R', agoS: 0.9, pinned: true }], fallS: 4.3 }] }),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.late, 'bad')).toEqual([])
    expect(texts(all.late, 'info')).toContain('Morreu aos 2:20 com peito de volta da recarga só 0,9 s antes, sem tempo de usar.')
  })

  // an estimated cooldown knows only when it was surely back: it may have been back seconds before (albion-expert,
  // 2026-12-28: "sem tempo de usar" only when the server fixed it)
  it('an estimated cooldown never says "sem tempo de usar"', () => {
    const all = {
      est: bd({
        dead: [[140, 300]],
        deaths: [{ t: 140, ready: [], justBack: [{ key: 'R', agoS: 0.9, pinned: false, mayAgoS: 3.4 }], fallS: 4.3 }],
      }),
      blind: bd({
        dead: [[140, 300]],
        deaths: [{ t: 140, ready: [], justBack: [{ key: 'R', agoS: 0.9, pinned: false, mayAgoS: null }], fallS: 4.3 }],
      }),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.est, 'bad')).toEqual([])
    expect(texts(all.est, 'info')).toContain(
      'Morreu aos 2:20 com peito de volta da recarga com certeza só 0,9 s antes; pode ter voltado há até 3,4 s.',
    )
    expect(texts(all.blind, 'info')).toContain(
      'Morreu aos 2:20 com peito de volta da recarga com certeza só 0,9 s antes; pode ter voltado antes.',
    )
  })

  // out of every recorder's sight before it: nothing is known of the defensives (2026-12-22 audit: two deaths read
  // "com as defensivas em recarga" after the player had left the recorders' view)
  it('out of sight never says the defensives were on cooldown', () => {
    const all = { gone: bd({ dead: [[140, 300]], deaths: [{ t: 140, seen: false, ready: [] }] }) }
    finishBreakdowns(all, peers())
    expect(texts(all.gone).some((x) => x.includes('em recarga'))).toBe(false)
    expect(texts(all.gone, 'info')).toContain('Morreu aos 2:20 fora da vista dos gravadores: sem dado das defensivas.')
  })

  it('riding is shown, never a fault', () => {
    const all = { rider: bd({ mounted: [[0, 200]] }) }
    finishBreakdowns(all, peers())
    expect(texts(all.rider, 'warn')).toEqual([])
    expect(texts(all.rider, 'info').some((x) => x.includes('montado durante a luta'))).toBe(true)
  })

  // a player barely seen: what happened before the death is unknown, so it is a fact, not a fault
  it('is never a fault for a player barely seen', () => {
    const all = {
      me: bd({ seenShare: 0.3, dead: [[140, 300]], deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8 }] }),
      other: bd(),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'bad')).toEqual([])
    expect(texts(all.me, 'info').some((x) => x.includes('caiu de 70% de vida em 8 s'))).toBe(true)
  })

  // the user's decision (2026-12-10): what a recorder saw is judged, however many recorded it
  it('is a fault whenever a recorder saw it, with the low health and the potion ready too', () => {
    const all = {
      me: bd({ dead: [[140, 300]], deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8 }], lowHealth: [{ t: 100, pct: 20 }] }),
      other: bd(),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'bad')).toHaveLength(1)
    expect(texts(all.me, 'warn').some((x) => x.includes('poção pronta'))).toBe(true)
    expect(all.me.notes.some((n) => /só uma (conta|gravação)/.test(n.text))).toBe(false)
  })

  it('among the first of ours, early in the fight, is a positioning question', () => {
    const all = {
      first: bd({ dead: [[20, 300]], deaths: [{ t: 20, ready: [] }] }),
      late: bd({ dead: [[250, 300]], deaths: [{ t: 250, ready: [] }] }),
      alive: bd(),
    }
    finishBreakdowns(all, peers())
    expect(all.first.earlyDeath).toEqual({ at: 20, order: 1 })
    expect(texts(all.first, 'warn').some((x) => x.includes('primeiro dos nossos'))).toBe(true)
    expect(all.late.earlyDeath).toBeNull()
  })

  // 2026-12-14: two healers killed by third parties before the fight, seen only in the kill feed
  it('is no question for a death nobody saw in the fight (before it, out of sight)', () => {
    const all = {
      unseen: bd({ active: [[60, 300]], dead: [[10, 59]], deaths: [{ t: 10, ready: [] }] }),
      // in the fight at first, then out of sight: a death 15 s later is no death in the fight either (clock in seconds)
      gone: bd({ active: [[50, 55]], dead: [[70, 300]], deaths: [{ t: 70, ready: [] }] }),
      first: bd({ active: [[50, 80]], dead: [[80, 300]], deaths: [{ t: 80, ready: [] }] }),
      alive: bd({ active: [[50, 300]] }),
    }
    finishBreakdowns(all, peers())
    expect(all.unseen.earlyDeath).toBeNull()
    expect(all.gone.earlyDeath).toBeNull()
    expect(texts(all.unseen, 'warn').some((x) => x.includes('dos nossos a morrer'))).toBe(false)
    expect(all.first.earlyDeath).toEqual({ at: 80, order: 1 })
  })
})

// 2026-12-13/14 audits: a Demon Armor wearer with 0 damage and 3.9k reflected showed it nowhere
describe('reflected damage', () => {
  it('is said apart from the damage dealt', () => {
    const all = { me: bd({ totals: { ...bd().totals, damage: 0, reflected: 3917 } }), other: bd() }
    finishBreakdowns(all, peers())
    expect(all.me.notes.some((n) => n.tone === 'info' && n.text.startsWith('Refletiu 3.917 de dano'))).toBe(true)
    expect(all.other.notes.some((n) => n.text.includes('refletido'))).toBe(false)
  })
})

// 2026-12-24 audit A-24-5: the CC who opened 28 drops read "Drops: certo em 0 de 6", a warning
describe('the drops a CC opened', () => {
  it('are said first and count as right for the tone', () => {
    const drops = { graded: 6, good: 0, late: 0, early: 0, notUsed: 0, missed: 6, excused: 0, opened: 28 }
    const all = {
      Opener1: bd({ role: 'Tanque / engage', drops }),
      Few1: bd({ role: 'Tanque / engage', drops: { ...drops, opened: 1 } }),
      other: bd(),
    }
    finishBreakdowns(all, peers())
    expect(all.Opener1.notes.find((n) => n.text.startsWith('Drops:'))).toMatchObject({
      tone: 'good',
      text: 'Drops: abriu 28; nos outros, certo em 0 de 6 (6 sem acertar ninguém).',
    })
    expect(all.Few1.tones?.drops).toBe('warn')
  })

  // review 2026-12-25 (uma-verdade U1): the note counted the opened drops as right, the guild's average did not
  it("count as right in the guild's average too, one share everywhere (dropShare)", () => {
    const drops = (graded: number, good: number, opened: number) => ({
      graded,
      good,
      late: 0,
      early: 0,
      notUsed: 0,
      missed: graded - good,
      excused: 0,
      opened,
    })
    const all = {
      Opener1: bd({ role: 'Tanque / engage', drops: drops(2, 0, 8) }),
      Tank2: bd({ role: 'Tanque / engage', drops: drops(4, 2, 0) }),
      Tank3: bd({ role: 'Tanque / engage', drops: null }),
    }
    finishBreakdowns(all, peers())
    expect(dropShare(all.Opener1.drops)).toBe(0.8)
    expect(dropShare({ ...drops(0, 0, 0) })).toBeNull()
    expect(all.Tank2.average?.dropsGood).toBe(0.65)
    expect(all.Opener1.tones?.drops).toBe('good')
  })
})

// 2026-12-24 audit A-24-7: "atingido em 16 engages; usou defensiva em 1" for a healer who lost 73-460 in 12 of them
describe('the engages that asked a reaction', () => {
  it('are the ones they were in danger in, never every hit', () => {
    const engages = (pressed: number) => ({ hit: 16, reacted: 1, died: 0, pressed, pressedReacted: 1 })
    const all = {
      Few1: bd({ engages: engages(2) }),
      Many1: bd({ engages: engages(4) }),
      Old1: bd({ engages: { hit: 16, reacted: 1, died: 0 } }),
      other: bd(),
    }
    finishBreakdowns(all, peers())
    const said = (name: keyof typeof all) =>
      all[name].notes.filter((n) => /engages inimigos/.test(n.text) && !n.text.startsWith('Engages')).map((n) => [n.tone, n.text])
    expect(said('Few1')).toEqual([])
    expect(said('Many1')).toEqual([
      ['warn', 'Em perigo em 4 engages inimigos (caiu ou ficou abaixo de 70% de vida); usou defensiva, poção ou bota em 1.'],
    ])
    // older reports: as they were
    expect(said('Old1')).toEqual([['warn', 'Atingido em 16 engages inimigos; usou defensiva, poção ou bota em 1.']])
  })
})

// Marcos, 2026-12-10: seen in 40–70% of the fight, only what is judged inside the time seen stays a fault
describe('a player seen in part of the fight', () => {
  it('keeps the graded drops and a death with a defensive ready as faults; the rest is said, not held against them', () => {
    const half = (extra: Partial<PlayerBreakdown>) =>
      bd({
        role: 'Cura',
        seenShare: 0.55,
        healedEngages: { of: 6, healed: 1, average: 900 },
        away: [[200, 260]],
        drops: { graded: 4, good: 1, late: 3, early: 0, notUsed: 0, missed: 0, excused: 0 },
        dead: [[140, 300]],
        deaths: [{ t: 140, ready: ['R'], controlled: false, fallS: 8 }],
        ...extra,
      })
    const all = { Half1: half({}), Whole1: half({ seenShare: 0.95 }), other: bd() }
    finishBreakdowns(all, peers())
    const h = all.Half1
    // judged in sight: still faults
    expect(texts(h, 'warn').some((x) => x.startsWith('Drops: certo em 1 de 4'))).toBe(true)
    expect(texts(h, 'bad').some((x) => x.includes('caiu de 70% de vida em 8 s'))).toBe(true)
    expect(h.tones?.drops).toBe('warn')
    // leaning on the time unseen: information
    expect(texts(h, 'info').some((x) => x.startsWith('Engages inimigos que pegaram'))).toBe(true)
    expect(texts(h, 'info').some((x) => x.includes('longe da ação'))).toBe(true)
    expect(texts(h, 'warn').filter((x) => !x.startsWith('Drops:'))).toEqual([])
    expect(h.tones?.away ?? null).toBeNull()
    expect(h.notes[0]?.text).toBe(
      'Visto em 55% da luta: o que fez longe de quem gravava não aparece, então dano, cura e acertos podem estar abaixo do real; só drops e mortes com defensiva pronta contam como erro.',
    )
    // the same player seen well: all of it is a fault
    expect(texts(all.Whole1, 'warn').some((x) => x.startsWith('Engages inimigos que pegaram'))).toBe(true)
    expect(all.Whole1.tones?.away).toBe('warn')
  })
})

describe('the drop skill', () => {
  it('is not blamed for its rhythm with a count (held for the call): only in a brawl', () => {
    const e = slot({ key: 'E', held: true, perMin: 0.5 })
    const all = {
      me: bd({ slots: [e] }),
      other1: bd({ slots: [slot({ key: 'E', held: true, perMin: 2 })] }),
      other2: bd({ slots: [slot({ key: 'E', held: true, perMin: 2 })] }),
    }
    finishBreakdowns(all, peers({ me: 'X', other1: 'X', other2: 'X' }))
    const rhythm = all.me.notes.find((n) => n.text.includes('usos/min'))
    expect(rhythm?.topic).toBe('brawl')
  })

  // 2026-12-10: a 72 s Time Freeze at 0.8/min "behind" another's 1.7/min: its own recast allows ~0.83/min
  it('is never asked above what its own recast allows', () => {
    const e = (perMin: number) => slot({ key: 'E', spell: 'TIME_FREEZE', recastS: 72, perMin })
    const all = { me: bd({ slots: [e(0.8)] }), other1: bd({ slots: [e(1.7)] }), other2: bd({ slots: [e(1.7)] }) }
    finishBreakdowns(all, peers({ me: 'X', other1: 'X', other2: 'X' }))
    expect(all.me.notes.some((n) => n.text.includes('usos/min'))).toBe(false)
  })

  // review 2026-12-25 (A4-8): one other player of the same weapon with a few uses read "W 0 usos/min; o outro: 0,6/min";
  // a weapon's rhythm needs PEERS_MIN others, as the averages do
  it('is compared with the same weapon only with enough others behind it', () => {
    const w = (perMin: number) => slot({ key: 'W', perMin })
    const one = { me: bd({ slots: [w(0)] }), other1: bd({ slots: [w(0.6)] }) }
    finishBreakdowns(one, peers({ me: 'X', other1: 'X' }))
    expect(one.me.slots[0]?.peers).toBeNull()
    expect(one.me.notes.some((n) => n.text.includes('usos/min'))).toBe(false)
    const two = { me: bd({ slots: [w(0)] }), other1: bd({ slots: [w(0.6)] }), other2: bd({ slots: [w(0.8)] }) }
    finishBreakdowns(two, peers({ me: 'X', other1: 'X', other2: 'X' }))
    expect(two.me.slots[0]?.peers).toMatchObject({ n: PEERS_MIN, median: 0.7 })
    expect(texts(two.me, 'warn').some((x) => x.endsWith(': 0 usos/min; os outros 2 com X: 0,7/min.'))).toBe(true)
  })
})

// a short fight: 8 casts of damaging skills with 0 damage seen never reaches hitsUnseen's 20 casts, yet their hits were
// out of view (2026-12-24 review: "Participou de 0 dos 6 abates" and "Q 4,1 usos/min" read warnings)
describe('a damage dealer with almost no damage seen', () => {
  it('is never faulted on kills or on the weapon rhythm', () => {
    const q = (perMin: number) => slot({ perMin })
    const blind = { damage: 0, healing: 0, overheal: 0, selfHealing: 0, taken: 2000, ccS: 0, casts: 8, potions: 0, deaths: 0 }
    const all = {
      me: bd({ totals: blind, slots: [q(1)], kills: { took: 0, of: 6 } }),
      seen: bd({ slots: [q(1)], kills: { took: 0, of: 6 } }),
      other1: bd({ slots: [q(5)] }),
      other2: bd({ slots: [q(5)] }),
    }
    finishBreakdowns(all, peers({ me: 'X', seen: 'X', other1: 'X', other2: 'X' }))
    expect(all.me.hitsUnseen).toBeFalsy()
    expect(texts(all.me, 'warn')).toEqual([])
    expect(texts(all.me, 'info').some((x) => x.startsWith('Participou de 0 dos 6 abates'))).toBe(true)
    expect(texts(all.me, 'info').some((x) => x.includes('usos/min'))).toBe(true)
    // the same numbers with their damage seen: both are faults
    expect(texts(all.seen, 'warn').some((x) => x.startsWith('Participou de 0 dos 6 abates'))).toBe(true)
    expect(texts(all.seen, 'warn').some((x) => x.includes('usos/min'))).toBe(true)
  })
})

describe('what had no data', () => {
  it('is said with the nudge to record, never hidden', () => {
    const all = { me: bd({ noData: 2 }), seen: bd() }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'info')).toContain(
      'Sem dado em 2 julgamentos dele: não deu para ver onde ele estava (ou se o golpe acertou), então não conta como erro. Mais gente gravando completa o quadro: o jogo só manda a posição de quem grava, e cada gravador vê ~40 m ao redor.',
    )
    expect(all.seen.notes.some((n) => n.text.includes('Mais gente gravando'))).toBe(false)
  })
})

describe('what a caller asks', () => {
  it('says the numbers are partial when the player was only partly seen', () => {
    const all = { me: bd({ seenShare: 0.6 }), other: bd() }
    finishBreakdowns(all, peers())
    expect(all.me.notes[0]?.text).toContain('Visto em 60% da luta')
    expect(texts(all.other).some((x) => x.includes('Visto em'))).toBe(false)
  })

  // came late: the time before they showed up is not "far from the recorders"
  it('says when a late arrival came instead of "far from the recorders"', () => {
    const all = { barely: bd({ seenShare: 0.28, arrived: 110 }), partly: bd({ seenShare: 0.6, arrived: 65 }), far: bd({ seenShare: 0.28 }) }
    finishBreakdowns(all, peers())
    expect(all.barely.notes[0]?.text).toBe(
      'Chegou aos 1:50: visto só a partir dali (28% da luta), então os números dele são parciais e nada aqui conta como erro.',
    )
    expect(all.partly.notes[0]?.text).toBe(
      'Chegou aos 1:05: visto só a partir dali (60% da luta), então dano, cura e acertos contam só dali em diante; só drops e mortes com defensiva pronta contam como erro.',
    )
    expect(all.far.notes[0]?.text).toContain('(longe de quem gravava)')
    expect(texts(all.barely).some((x) => x.includes('longe de quem gravava'))).toBe(false)
  })

  // mounted is shown, never a fault (Marcos, 2026-12-21); away on foot is
  it('points at a damage dealer away in the middle of the fight, and only shows the riding', () => {
    const all = {
      me: bd({
        mounted: [[100, 160]],
        away: [[200, 260]],
      }),
      other: bd(),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'info').some((x) => x.includes('60 s montado'))).toBe(true)
    expect(texts(all.me, 'warn').some((x) => x.includes('60 s longe da ação'))).toBe(true)
  })

  // 2026-12-18 audit: a CC on the horse from 7:02 to 8:20 through 3 of the group's drops, each read "chegando na luta"
  it('says when a player rode through the group’s drops, never as a fault', () => {
    const all = {
      me: bd({
        mounted: [
          [30, 40],
          [422, 470],
        ],
        // the ride whole (out of sight from 7:50 on)
        rides: [{ at: [422, 500], drops: 3 }],
      }),
      other: bd(),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'info')).toContain('Ficou montado de 7:02 a 8:20 (78 s), em 3 drops do grupo.')
    expect(texts(all.me, 'warn').some((x) => x.includes('montado'))).toBe(false)
  })

  it('points at a backline player under far more CC than the same role', () => {
    const all = {
      me: bd({ controlled: [[10, 40]] }),
      a: bd({ controlled: [[10, 15]] }),
      b: bd({ controlled: [[10, 15]] }),
    }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'warn').some((x) => x.includes('sob CC') && x.includes('posição exposta'))).toBe(true)
    expect(texts(all.a, 'warn').some((x) => x.includes('posição exposta'))).toBe(false)
  })

  // review 2026-12-25 (A4-6): the note compared seconds in all, so one who fought twice as long read twice as exposed;
  // per minute in combat, as the damage taken
  it('compares the time under CC per minute in combat, never the seconds in all', () => {
    // 30 s under CC over 10 min against 5 s over 1 min each: less per minute, no note
    const long = {
      me: bd({ activeS: 600, controlled: [[10, 40]] }),
      a: bd({ activeS: 60, controlled: [[10, 15]] }),
      b: bd({ activeS: 60, controlled: [[10, 15]] }),
    }
    finishBreakdowns(long, peers())
    expect(texts(long.me, 'warn').some((x) => x.includes('posição exposta'))).toBe(false)
    // the same 30 s over 5 min against 5 s over 5 min: 6 s/min against the role's 2,7 (them and the two others)
    const all = { me: bd({ controlled: [[10, 40]] }), a: bd({ controlled: [[10, 15]] }), b: bd({ controlled: [[10, 15]] }) }
    finishBreakdowns(all, peers())
    expect(texts(all.me, 'warn')).toContain(
      'Ficou 30 s sob CC, 6 s por minuto de luta, 2,2× a média dos DPS da guilda (2,7 s/min): posição exposta.',
    )
    // the page's "Sob CC" card reads the same average (controlledPerMinRole, perMin's division); the old seconds in
    // all are no longer written (uma-verdade, 2026-12-25)
    expect(all.me.average?.controlledPerMinRole).toBeCloseTo((30 / 5 + 5 / 5 + 5 / 5) / 3, 2)
    expect(perMin(all.me, 30)).toBe(6)
    expect(all.me.average).not.toHaveProperty('controlledS')
  })

  it('ranks against the same weapon when three or more fought with it', () => {
    const all = {
      me: bd({ totals: { ...bd().totals, damage: 60_000 } }),
      a: bd(),
      b: bd(),
      c: bd({ totals: { ...bd().totals, damage: 90_000 } }),
    }
    finishBreakdowns(all, peers({ me: 'Arco', a: 'Arco', b: 'Arco', c: 'Prisma' }))
    expect(all.me.rank).toMatchObject({ place: 1, of: 3, weapon: true })
    expect(texts(all.me).some((x) => x.includes('1º de 3 com Arco'))).toBe(true)
    // the only one with its weapon: against the role
    expect(all.c.rank).toMatchObject({ place: 1, of: 4 })
    expect(all.c.rank?.weapon).toBeUndefined()
  })

  // 2026-12-14: three Rootbounds with no CC measured each read "1º de 3" in a good tone
  it('ranks nobody on nothing: 0 per minute, or all the same', () => {
    const support = () => bd({ role: 'Suporte', totals: { ...bd().totals, ccS: 0 } })
    const all = { a: support(), b: support(), c: support() }
    finishBreakdowns(all, peers({ a: 'Enraizado', b: 'Enraizado', c: 'Enraizado' }))
    expect([all.a.rank, all.b.rank, all.c.rank]).toEqual([null, null, null])
  })
})

describe("a healer's overheal", () => {
  const healer = (overheal: number, extra: Partial<PlayerBreakdown> = {}) =>
    bd({ role: 'Cura', totals: { ...bd().totals, damage: 0, healing: 25_000, overheal }, ...extra })
  // a channeled heal on the Q overheals by design (Kielzze, 75% with a Wild Staff); 0 deaths of ours: nothing
  // to blame (Trizfei, 71%) (2026-12-10 audit)
  it('is a fault only past the same weapon and with allies dying while it spilled over', () => {
    const all = {
      calm: healer(75_000, { overhealFalls: 0 }),
      fell: healer(75_000, { overhealFalls: 2 }),
      a: healer(20_000),
      b: healer(25_000),
      alone: healer(75_000, { overhealFalls: 6 }),
    }
    finishBreakdowns(all, peers({ calm: 'Sagrado', fell: 'Sagrado', a: 'Sagrado', b: 'Sagrado', alone: 'Selvagem' }))
    expect(texts(all.calm, 'warn')).toEqual([])
    expect(texts(all.calm, 'info').some((x) => x.includes('75% da cura foi overheal, sem aliado morrendo'))).toBe(true)
    expect(all.calm.tones?.overheal).toBeNull()
    expect(texts(all.fell, 'warn').some((x) => x.includes('2 aliados morreram'))).toBe(true)
    expect(all.fell.tones?.overheal).toBe('warn')
    // nobody else with the weapon: context, whatever happened around
    expect(texts(all.alone, 'warn')).toEqual([])
  })

  it('like the others with the same weapon is context', () => {
    const all = { me: healer(75_000, { overhealFalls: 3 }), a: healer(70_000), b: healer(80_000) }
    finishBreakdowns(all, peers({ me: 'Selvagem', a: 'Selvagem', b: 'Selvagem' }))
    expect(all.me.overhealPeer).toBe(0.75)
    expect(texts(all.me, 'warn')).toEqual([])
    expect(texts(all.me, 'info').some((x) => x.includes('como os outros com a mesma arma'))).toBe(true)
  })
})

describe('a weapon nobody saw', () => {
  // the user's decision (2026-12-10): no role guessed, out of every average, ranking and comparison
  it('is in no average, no ranking and no comparison, its own or the others', () => {
    const all = {
      unseen: bd({ role: 'Arma não vista', totals: { ...bd().totals, damage: 900_000, taken: 900_000 } }),
      a: bd(),
      b: bd(),
      c: bd({ totals: { ...bd().totals, damage: 60_000 } }),
    }
    finishBreakdowns(all, peers())
    expect(all.unseen.average).toBeNull()
    expect(all.unseen.rank).toBeNull()
    expect(all.a.average?.players).toBe(3)
    expect(all.a.average?.damagePerMin).toBe(Math.round((40_000 / 5) * 100) / 100)
    expect(all.c.rank).toMatchObject({ place: 1, of: 3 })
  })
})

describe('little fighting time', () => {
  it('is said, and the player is not compared', () => {
    const all = { me: bd({ activeS: 40, active: [[0, 40]] }), a: bd(), b: bd(), c: bd() }
    finishBreakdowns(all, peers())
    expect(all.me.notes[0]?.text).toContain('Esteve na luta só 40 s')
    expect(all.me.rank).toBeNull()
    // no average to read their numbers against either (the page shows no ▲▼)
    expect(all.me.average).toBeNull()
  })
})

describe("the guild's average", () => {
  it('leaves out who was barely seen and whose hits never reached the recordings', () => {
    const all = {
      a: bd({ slots: [slot({})] }),
      b: bd(),
      partly: bd({ seenShare: 0.5, totals: { ...bd().totals, damage: 0 } }),
      // casts the same damaging skill others hit with, and nothing of it was seen
      blind: bd({ slots: [slot({ damage: 0, uses: Array(25).fill(10) })], totals: { ...bd().totals, damage: 0, casts: 40 } }),
    }
    finishBreakdowns(all, peers())
    expect(all.a.average?.players).toBe(2)
    expect(all.a.average?.damagePerMin).toBe(6000)
  })
})

// the page's tiles read these tones and nothing else (no cut of their own in the page's script)
describe("the page's tones", () => {
  it('are written for every judged number, the stop only for the front line', () => {
    const all = {
      healer: bd({ role: 'Cura', healedEngages: { of: 5, healed: 4, average: 100 } }),
      support: bd({ role: 'Suporte', supportedEngages: { of: 4, helped: 1, allies: 2 }, stops: { did: 1, could: 2 } }),
      dps: bd({ stops: { did: 0, could: 3 } }),
    }
    finishBreakdowns(all, peers())
    expect(all.healer.tones?.healedEngages).toBe('good')
    expect(all.support.tones?.supportedEngages).toBe('warn')
    expect(all.support.tones?.stops).toBe('warn')
    // a damage dealer's stops are shown, never judged
    expect(all.dps.tones?.stops).toBeNull()
    // every key there, null when not judged: the page tells a report from before them by `rank`
    expect(all.dps.tones && 'rank' in all.dps.tones).toBe(true)
  })

  it('reads presence against our median in a big fight, against fixed bars otherwise', () => {
    const all = {
      low: bd({ presence: { share: 0.2, median: 0.5 } }),
      high: bd({ presence: { share: 0.8, median: 0.5 } }),
      small: bd({ presence: { share: 0.3, median: null } }),
      fine: bd({ presence: { share: 0.62, median: null } }),
    }
    finishBreakdowns(all, peers())
    expect(all.low.tones?.presence).toBe('warn')
    expect(all.high.tones?.presence).toBe('good')
    expect(all.small.tones?.presence).toBe('warn')
    expect(all.fine.tones?.presence).toBe('good')
  })
})

describe('presence', () => {
  // 5 s slices; the fight 0–40 s; seen in slices 0..7, hit in 0..3, dead from 20 s on (slices 4..7 do not count)
  const series = {
    sliceSeconds: 5,
    seen: { A: [0, 1, 2, 3, 4, 5, 6, 7], B: [0, 1, 2, 3] },
    players: { A: [0, 1, 2, 3].map((s) => [s, 100]), B: [[0, 100]] },
  }
  it('is the share of the slices seen alive in which the player hit an enemy', () => {
    expect(presenceShare(series, [[0, 40]], 'A', { dead: [[20, 40]], unseen: [] })).toBe(1)
    expect(presenceShare(series, [[0, 40]], 'A', { dead: [], unseen: [] })).toBe(0.5)
    expect(presenceShare(series, [[0, 40]], 'B', undefined)).toBe(0.25)
  })
  it('is written on the breakdowns, with no median in a small fight', () => {
    const all = { A: bd({ dead: [[20, 40]] }), B: bd() }
    addPresence(all, { series, fight: [[0, 40]], style: { players: {} } as never }, ['A', 'B'])
    expect(all.A.presence).toEqual({ share: 1, median: null })
    expect(all.B.presence).toEqual({ share: 0.25, median: null })
    // no brawl reading: nothing
    addPresence(all, { series, fight: [[0, 40]], style: null }, ['A', 'B'])
    expect(all.A.presence).toBeUndefined()
  })
})
