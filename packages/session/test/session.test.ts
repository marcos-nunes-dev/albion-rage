import { describe, expect, it } from 'vitest'
import {
  buildRoster,
  emptyPresence,
  isStale,
  MemoryHub,
  PRESENCE_LIMITS,
  PresenceClient,
  type RecorderPresence,
  rolesOf,
  type SessionInfo,
  shouldClaimCaller,
} from '../src'

const flush = () => new Promise((r) => setTimeout(r, 0))
const NOW = 1_000_000

const session = (patch: Partial<SessionInfo> = {}): SessionInfo => ({
  id: 's1',
  iAmCaller: false,
  comp: 'Comp',
  compConfig: null,
  caller: 'Caller',
  callers: [
    { name: 'Caller', dropSlot: 'E', dropKey: null },
    { name: 'Sub', dropSlot: null, dropKey: 'F9' },
  ],
  defenseCallers: [{ name: 'Tank', slot: 'armor', key: null }],
  openedBy: 'Caller',
  openedAt: NOW - 60_000,
  closedAt: null,
  callerSeenAt: NOW,
  ...patch,
})

const presence = (character: string, patch: Partial<RecorderPresence> = {}): RecorderPresence => ({
  ...emptyPresence(`c-${character}`, '1', 'gd', NOW),
  userId: `u-${character}`,
  character,
  guild: 'SLICED',
  status: 'recording',
  cluster: '0309',
  lastPacketAt: NOW - 500,
  ...patch,
})

describe('roles', () => {
  it('knows the owner, the callers and the defense callers', () => {
    const s = session()
    expect(rolesOf(s, 'Caller')).toEqual(['caller', 'subCaller'])
    expect(rolesOf(s, 'Sub')).toEqual(['subCaller'])
    expect(rolesOf(s, 'Tank')).toEqual(['defense'])
    expect(rolesOf(s, 'Outro')).toEqual([])
    // the owner who is not the caller of the fight keeps running the session
    expect(rolesOf(session({ callers: [] }), 'Caller')).toEqual(['caller'])
  })

  it('the first online sub-caller takes over when the caller is silent', () => {
    const silent = session({ callerSeenAt: NOW - PRESENCE_LIMITS.callerSilentMs - 1 })
    const online = [presence('Sub')]
    expect(shouldClaimCaller(session(), 'Sub', online, NOW)).toBe(false)
    expect(shouldClaimCaller(silent, 'Sub', online, NOW)).toBe(true)
    expect(shouldClaimCaller(silent, 'Sub', [...online, presence('Caller')], NOW)).toBe(false)
    expect(shouldClaimCaller(silent, 'Tank', online, NOW)).toBe(false)
  })
})

describe('roster', () => {
  it('lists problems first, roles, and players in the fight without the app', () => {
    const roster = buildRoster(
      session(),
      [
        presence('Caller', { seen: ['Sub', 'Semapp'] }),
        presence('Sub'),
        presence('Cego', { status: 'noTraffic', cluster: null }),
        presence('Longe', { cluster: '4201' }),
        presence('SemMapa', { cluster: null }),
        presence('Velho', { gameDataVersion: 'old' }),
        presence('Caiu', { updatedAt: NOW - PRESENCE_LIMITS.staleMs - 1 }),
      ],
      new Map(),
      NOW,
    )
    expect(roster.rows.map((r) => [r.character, r.status, r.roles.join()])).toEqual([
      ['Caiu', 'dropped', ''],
      ['Cego', 'noTraffic', ''],
      ['Velho', 'outdated', ''],
      ['Longe', 'otherMap', ''],
      ['SemMapa', 'noMap', ''],
      ['Caller', 'recording', 'caller,subCaller'],
      ['Sub', 'recording', 'subCaller'],
    ])
    expect(roster.withoutApp).toEqual([
      { name: 'Semapp', roles: [], inView: true },
      { name: 'Tank', roles: ['defense'], inView: false }, // role holder out of view, without the app
    ])
    expect(roster.rows.find((r) => r.character === 'Caller')?.userId).toBe('u-Caller')
    // recording without knowing the map still records the fight
    expect(roster.recording).toBe(3)
  })

  it('players without the app can hold roles; out of view they stay listed to take the role back', () => {
    const s = session({
      callers: [{ name: 'Martelo', dropSlot: 'E', dropKey: null }],
      defenseCallers: [{ name: 'Demonio', slot: 'armor', key: null }],
    })
    const roster = buildRoster(s, [presence('Caller', { seen: ['Martelo', 'Semapp'] })], new Map(), NOW)
    expect(roster.withoutApp).toEqual([
      { name: 'Martelo', roles: ['subCaller'], inView: true },
      { name: 'Semapp', roles: [], inView: true },
      { name: 'Demonio', roles: ['defense'], inView: false },
    ])
    expect(roster.suggestions.some((x) => x.startsWith('2 jogadores na luta sem o app'))).toBe(true)
  })
})

describe('presence on a session channel', () => {
  it('members of the same session see each other; another session is separate', async () => {
    const hub = new MemoryHub()
    const a = new PresenceClient(hub, presence('A'))
    const b = new PresenceClient(hub, presence('B'))
    const c = new PresenceClient(hub, presence('C'))
    a.join('s1')
    b.join('s1')
    c.join('s2')
    await flush()
    const names = (client: PresenceClient) =>
      client
        .presences()
        .map((p) => p.character)
        .sort()
    expect(names(a)).toEqual(['A', 'B'])
    expect(names(c)).toEqual(['C'])
    await b.leave()
    await flush()
    expect(names(a)).toEqual(['A'])
  })

  it('sends an unchanged presence only as a keepalive, and judges peers by when they were heard here', async () => {
    const hub = new MemoryHub()
    let clock = NOW
    const tracks: number[] = []
    const join = hub.join.bind(hub)
    hub.join = (name, id, onSync) => {
      const ch = join(name, id, onSync)
      const track = async (me: RecorderPresence) => {
        if (id === 'A') tracks.push(me.updatedAt)
        return ch.track(me)
      }
      return { ...ch, track }
    }
    const a = new PresenceClient(hub, presence('A', { clientId: 'A' }), () => clock)
    // B's PC clock is 10 minutes behind
    const b = new PresenceClient(hub, presence('B', { clientId: 'B' }), () => clock - 600_000)
    a.join('s1')
    b.join('s1')
    await flush()
    const sent = tracks.length
    await a.update({ status: 'noTraffic' })
    await a.update({ status: 'noTraffic' })
    clock += 5_000
    await a.update({ status: 'noTraffic' })
    expect(tracks.length).toBe(sent + 1) // the change once, nothing while unchanged
    clock += PRESENCE_LIMITS.keepaliveMs
    await a.update({ status: 'noTraffic' })
    expect(tracks.length).toBe(sent + 2) // the keepalive
    await b.update({ status: 'recording' })
    await flush()
    const peer = a.presences().find((p) => p.character === 'B')
    expect(peer && !isStale(peer, clock)).toBe(true)
  })

  it('never sends for the packet clock alone; a small change waits, the state goes at once', async () => {
    const hub = new MemoryHub()
    let clock = NOW
    let sends = 0
    const join = hub.join.bind(hub)
    hub.join = (name, id, onSync) => {
      const ch = join(name, id, onSync)
      const track = async (me: RecorderPresence) => {
        sends++
        return ch.track(me)
      }
      return { ...ch, track }
    }
    const a = new PresenceClient(hub, presence('A', { clientId: 'A' }), () => clock)
    a.join('s1')
    await flush()
    const start = sends
    for (let i = 0; i < 3; i++) {
      clock += 1_000
      await a.update({ lastPacketAt: clock, lastCombatAt: clock })
    }
    expect(sends).toBe(start)
    clock += 1_000
    await a.update({ seen: ['Mate'] })
    expect(sends).toBe(start) // within minGapMs of the last send
    await a.update({ status: 'noTraffic' })
    expect(sends).toBe(start + 1) // the state at once (with the waiting change)
  })

  it('reads the others only while listening (the caller, the sub-callers)', async () => {
    const hub = new MemoryHub()
    const calls: boolean[] = []
    const join = hub.join.bind(hub)
    hub.join = (name, id, onSync) => ({ ...join(name, id, onSync), listen: (on: boolean) => void calls.push(on) })
    const a = new PresenceClient(hub, presence('A'))
    a.join('s1')
    a.setListening(true)
    a.setListening(true)
    a.setListening(false)
    expect(calls).toEqual([false, true, false])
  })
})
