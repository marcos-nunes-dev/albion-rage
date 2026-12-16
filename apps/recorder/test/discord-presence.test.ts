import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  activityCommand,
  DISCORD_CLIENT_ID,
  DiscordPresence,
  encodeFrame,
  FrameReader,
  MAX_FRAME,
  OP,
  PRESENCE_HOLD_MS,
  RETRY_MS,
} from '../src/main/discord-presence'

/** A fake Discord pipe: what the app writes is read back as frames; Discord's answers are pushed in. */
class FakePipe extends PassThrough {
  readonly sent: { op: number; body: unknown }[] = []
  private readonly reader = new FrameReader()
  destroyedByApp = false
  override write(chunk: Buffer): boolean {
    this.sent.push(...(this.reader.push(chunk) ?? []))
    return true
  }
  override destroy(error?: Error): this {
    this.destroyedByApp = true
    return super.destroy(error)
  }
  answer(op: number, body: unknown): void {
    this.emit('data', encodeFrame(op, body))
  }
  get activities() {
    return this.sent.filter((f) => f.op === OP.frame).map((f) => f.body as ReturnType<typeof activityCommand>)
  }
}

const READY = { cmd: 'DISPATCH', evt: 'READY', data: { v: 1 } }
const TEXT = { details: 'Gravando as lutas' }

function setup(o: { enabled?: boolean; missing?: number } = {}) {
  let now = 1_000_000
  const pipes: FakePipe[] = []
  const paths: string[] = []
  const presence = new DiscordPresence({
    enabled: o.enabled ?? true,
    pid: 42,
    now: () => now,
    connect: (path) => {
      paths.push(path)
      const pipe = new FakePipe()
      pipes.push(pipe)
      // the first `missing` pipes have no Discord behind them
      if (paths.length <= (o.missing ?? 0)) queueMicrotask(() => pipe.emit('error', new Error('ENOENT')))
      return pipe
    },
  })
  return { presence, pipes, paths, advance: (ms: number) => (now += ms), at: () => now }
}

afterEach(() => vi.useRealTimers())

describe('the Discord pipe frames', () => {
  it('reads frames split across chunks and several in one chunk', () => {
    const a = encodeFrame(OP.frame, { n: 1 })
    const b = encodeFrame(OP.frame, { n: 2 })
    const r = new FrameReader()
    expect(r.push(a.subarray(0, 5))).toEqual([])
    expect(r.push(Buffer.concat([a.subarray(5), b]))).toEqual([
      { op: OP.frame, body: { n: 1 } },
      { op: OP.frame, body: { n: 2 } },
    ])
  })

  it("refuses a frame that is not Discord's before keeping it (a fake pipe)", () => {
    const huge = Buffer.alloc(8)
    huge.writeInt32LE(OP.frame, 0)
    huge.writeInt32LE(0x7fffffff, 4)
    expect(new FrameReader().push(huge)).toBeNull()
    expect(new FrameReader().push(encodeFrame(9, {}))).toBeNull()
    expect(new FrameReader().push(Buffer.alloc(MAX_FRAME + 16))).toBeNull()
    const junk = Buffer.concat([Buffer.from([1, 0, 0, 0, 3, 0, 0, 0]), Buffer.from('{x}')])
    expect(new FrameReader().push(junk)).toBeNull()
  })
})

describe('the card on Discord', () => {
  it('carries only fixed text, the logo, the start and the site (no character, guild or map)', () => {
    const cmd = activityCommand(42, 123, TEXT, '1')
    expect(cmd.args.activity).toEqual({
      type: 0,
      details: 'Gravando as lutas',
      timestamps: { start: 123 },
      assets: { large_image: 'logo', large_text: 'Albion Rage' },
      buttons: [{ label: 'albionrage.com', url: 'https://albionrage.com' }],
      instance: false,
    })
  })

  it('opens the pipe only while recording, sends the card after the handshake, and only on a change', async () => {
    const { presence, pipes, advance } = setup()
    presence.update(false, TEXT)
    expect(pipes).toHaveLength(0)
    presence.update(true, TEXT)
    const pipe = pipes[0] as FakePipe
    expect(pipe.sent[0]).toEqual({ op: OP.handshake, body: { v: 1, client_id: DISCORD_CLIENT_ID } })
    expect(pipe.activities).toHaveLength(0)
    pipe.answer(OP.frame, READY)
    expect(pipe.activities).toHaveLength(1)
    const start = pipe.activities[0]?.args.activity.timestamps.start
    advance(5000)
    presence.update(true, TEXT)
    presence.update(true, TEXT)
    // the same card: nothing new written, and the start stays the first moment seen
    expect(pipe.activities).toHaveLength(1)
    presence.update(true, { details: 'Recording the fights' })
    expect(pipe.activities).toHaveLength(2)
    expect(pipe.activities[1]?.args.activity.timestamps.start).toBe(start)
  })

  it('holds through a quiet moment and closes the pipe once the game is gone', () => {
    const { presence, pipes, advance } = setup()
    presence.update(true, TEXT)
    const pipe = pipes[0] as FakePipe
    pipe.answer(OP.frame, READY)
    advance(PRESENCE_HOLD_MS - 1)
    presence.update(false, TEXT)
    expect(pipe.destroyedByApp).toBe(false)
    advance(1)
    presence.update(false, TEXT)
    expect(pipe.destroyedByApp).toBe(true)
  })

  it('tries the next pipe when one has no Discord behind it', async () => {
    const { presence, paths } = setup({ missing: 2 })
    presence.update(true, TEXT)
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
    expect(paths.slice(0, 3)).toEqual(['\\\\?\\pipe\\discord-ipc-0', '\\\\?\\pipe\\discord-ipc-1', '\\\\?\\pipe\\discord-ipc-2'])
  })

  it('skips a pipe that never answers the handshake (something squatting discord-ipc-0)', async () => {
    vi.useFakeTimers()
    const { presence, pipes } = setup()
    presence.update(true, TEXT)
    expect(pipes).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect((pipes[0] as FakePipe).destroyedByApp).toBe(true)
    expect(pipes).toHaveLength(2)
    ;(pipes[1] as FakePipe).answer(OP.frame, READY)
    expect((pipes[1] as FakePipe).activities).toHaveLength(1)
  })

  it('waits before trying again when no Discord is open, then stops when the game closes', async () => {
    vi.useFakeTimers()
    const { presence, paths, advance } = setup({ missing: 100 })
    presence.update(true, TEXT)
    await vi.advanceTimersByTimeAsync(0)
    expect(paths).toHaveLength(10)
    await vi.advanceTimersByTimeAsync((RETRY_MS[0] as number) - 1)
    expect(paths).toHaveLength(10)
    await vi.advanceTimersByTimeAsync(1)
    expect(paths).toHaveLength(20)
    advance(PRESENCE_HOLD_MS)
    presence.update(false, TEXT)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(paths).toHaveLength(20)
  })

  it('drops a pipe that sends garbage and ignores what it does not ask for', () => {
    const { presence, pipes } = setup()
    presence.update(true, TEXT)
    const pipe = pipes[0] as FakePipe
    pipe.answer(OP.frame, READY)
    pipe.answer(OP.frame, { cmd: 'DISPATCH', evt: 'ACTIVITY_JOIN', data: { secret: 'x' } })
    expect(pipe.sent.filter((f) => f.op === OP.frame)).toHaveLength(1)
    expect(pipe.destroyedByApp).toBe(false)
    pipe.emit('data', Buffer.from('not a frame at all, just junk'))
    expect(pipe.destroyedByApp).toBe(true)
  })

  it('the switch: off closes the pipe and nothing opens while off; dispose closes it for good', () => {
    const { presence, pipes } = setup({ enabled: false })
    presence.update(true, TEXT)
    expect(pipes).toHaveLength(0)
    presence.setEnabled(true)
    expect(pipes).toHaveLength(1)
    presence.setEnabled(false)
    expect((pipes[0] as FakePipe).destroyedByApp).toBe(true)
    presence.setEnabled(true)
    presence.dispose()
    expect((pipes[1] as FakePipe).destroyedByApp).toBe(true)
    presence.update(true, TEXT)
    expect(pipes).toHaveLength(2)
  })
})
