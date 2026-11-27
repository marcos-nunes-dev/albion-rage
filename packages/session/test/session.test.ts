import { describe, expect, it } from 'vitest'
import { type KeyValueStore, MemoryHub, PRESENCE_LIMITS, SessionClient, type SessionState } from '../src'

const flush = () => new Promise((r) => setTimeout(r, 0))

function setup() {
  const hub = new MemoryHub()
  let clock = 1_000_000
  let ids = 0
  const now = () => clock
  const app = (clientId: string, store?: KeyValueStore, gameDataVersion = 'gd1') =>
    new SessionClient({ transport: hub, clientId, appVersion: '1', gameDataVersion, now, newId: () => `s${++ids}`, store })
  const advance = (ms: number) => {
    clock += ms
  }
  return { hub, app, advance, now }
}

const recording = (character: string, guild: string, alliance = '', extra: object = {}) => ({
  character,
  guild,
  alliance,
  status: 'recording' as const,
  cluster: '0309',
  lastPacketAt: 999_000,
  ...extra,
})

const last = (client: SessionClient) => {
  let s: SessionState | null = null
  client.onChange((x) => {
    s = x
  })()
  return s as unknown as SessionState
}

describe('session flow', () => {
  it('caller opens, guild members join by themselves, the roster shows them', async () => {
    const { app } = setup()
    const caller = app('c1')
    const member = app('m1')
    await caller.update(recording('Caller', 'SLICED', 'ALLY', { seen: ['Socador', 'Semapp'] }))
    await member.update(recording('Socador', 'SLICED', 'ALLY'))
    expect(await caller.open({ scope: 'guild', comp: 'Kite SLICED', caller: { dropSlot: 'E', dropKey: null } })).toBe('opened')
    await flush()

    expect(last(member).joined?.openedBy).toBe('Caller')
    const roster = last(caller).roster
    expect(roster?.rows.map((r) => [r.character, r.status, r.isCaller])).toEqual([
      ['Caller', 'recording', true],
      ['Socador', 'recording', false],
    ])
    expect(roster?.withoutApp).toEqual(['Semapp'])
    expect(roster?.suggestions.some((s) => s.includes('ideal é 3'))).toBe(true)
  })

  it('players of another guild of the alliance are asked before joining', async () => {
    const { app } = setup()
    const caller = app('c1')
    const ally = app('a1')
    await caller.update(recording('Caller', 'SLICED', 'ALLY'))
    await ally.update(recording('Amigo', 'OUTRA', 'ALLY'))
    await caller.open({ scope: 'alliance', comp: 'Kite SLICED', caller: { dropSlot: null, dropKey: 'F9' } })
    await flush()
    expect(last(ally).joined).toBeNull()
    expect(last(ally).invite?.openedBy).toBe('Caller')
    await ally.accept(last(ally).invite?.id as string)
    expect(last(ally).joined?.scope).toEqual({ kind: 'alliance', name: 'ALLY' })
  })

  it('a second caller becomes sub-caller and the session survives the first one leaving', async () => {
    const { app } = setup()
    const a = app('c1')
    const b = app('c2')
    await a.update(recording('Caller', 'SLICED'))
    await b.update(recording('SubCaller', 'SLICED'))
    await a.open({ scope: 'guild', comp: 'Kite', caller: { dropSlot: 'E', dropKey: null } })
    await flush()
    expect(await b.open({ scope: 'guild', comp: 'Kite', caller: { dropSlot: 'Q', dropKey: null } })).toBe('subCaller')
    expect(last(a).joined?.callers.map((c) => c.name)).toEqual(['Caller', 'SubCaller'])
    await a.stop()
    await flush()
    expect(last(b).joined?.id).toBe('s1')
    expect(last(b).isCaller).toBe(true)
  })

  it('flags dropped, blind, outdated and other-map recorders, problems first', async () => {
    const { app, advance } = setup()
    const caller = app('c1')
    await caller.update(recording('Caller', 'SLICED'))
    await caller.open({ scope: 'guild', comp: 'Kite', caller: { dropSlot: 'E', dropKey: null } })
    const blind = app('m1')
    const away = app('m2')
    const old = app('m3', undefined, 'gd0')
    const dies = app('m4')
    await blind.update(recording('Cego', 'SLICED', '', { status: 'noTraffic', cluster: null }))
    await away.update(recording('Longe', 'SLICED', '', { cluster: '4201' }))
    await old.update(recording('Velho', 'SLICED'))
    await dies.update(recording('Caiu', 'SLICED'))
    await flush()
    // everyone keeps sending heartbeats except m4, whose app died without leaving
    advance(PRESENCE_LIMITS.staleMs + 1000)
    for (const c of [caller, blind, away, old]) await c.update({})
    const rows = last(caller).roster?.rows.map((r) => [r.character, r.status]) ?? []
    expect(rows).toEqual([
      ['Caiu', 'dropped'],
      ['Cego', 'noTraffic'],
      ['Velho', 'outdated'],
      ['Longe', 'otherMap'],
      ['Caller', 'recording'],
    ])
  })

  it('a caller who restarts the app keeps running the same session', async () => {
    const { app } = setup()
    const data = new Map<string, string | null>()
    const store: KeyValueStore = { get: (k) => data.get(k) ?? null, set: (k, v) => data.set(k, v) }
    const first = app('c1', store)
    await first.update(recording('Caller', 'SLICED'))
    await first.open({ scope: 'guild', comp: 'Kite', caller: { dropSlot: 'E', dropKey: null } })
    await first.stop()
    const again = app('c1', store)
    await again.update(recording('Caller', 'SLICED'))
    await flush()
    expect(last(again).joined?.id).toBe('s1')
    expect(last(again).isCaller).toBe(true)
  })

  it('closes by itself after a long time without combat', async () => {
    const { app, advance } = setup()
    const caller = app('c1')
    await caller.update(recording('Caller', 'SLICED'))
    await caller.open({ scope: 'guild', comp: 'Kite', caller: { dropSlot: 'E', dropKey: null } })
    advance(PRESENCE_LIMITS.idleCloseMs + 1)
    await caller.update({})
    expect(last(caller).joined).toBeNull()
  })
})
