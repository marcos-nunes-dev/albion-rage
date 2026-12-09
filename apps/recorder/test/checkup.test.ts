import { describe, expect, it } from 'vitest'
import { parseScQuery, parseTasklist, regValue, upAdapterDescriptions } from '../src/main/checkup'
import type { AppState } from '../src/shared/api'
import { type CheckupProbe, checkupSteps, checkupVerdict, toolsIn } from '../src/shared/checkup'

// `sc query npcap` as a Portuguese Windows prints it (the state's number and word stay the same)
const SC_RUNNING = `NOME_DO_SERVIÇO: npcap
    TIPO                       : 1  KERNEL_DRIVER
    ESTADO                     : 4  RUNNING
                                (STOPPABLE, NOT_PAUSABLE, IGNORES_SHUTDOWN)
    CÓDIGO_DE_SAÍDA_DO_WIN32   : 0  (0x0)`
const SC_STOPPED = SC_RUNNING.replace('4  RUNNING', '1  STOPPED')
const SC_MISSING = `[SC] EnumQueryServicesStatus:OpenService FALHA 1060:

O serviço especificado não existe como serviço instalado.`

describe('reading Windows', () => {
  it('the Npcap service: running, stopped, missing', () => {
    expect(parseScQuery(SC_RUNNING)).toEqual({ installed: true, running: true })
    expect(parseScQuery(SC_STOPPED)).toEqual({ installed: true, running: false })
    expect(parseScQuery(SC_MISSING)).toEqual({ installed: false, running: false })
    expect(parseScQuery('')).toEqual({ installed: false, running: false })
  })

  it('registry values and the process list, with the tools that move the game traffic', () => {
    const reg = '\r\nHKEY_LOCAL_MACHINE\\...\\Parameters\r\n    AdminOnly    REG_DWORD    0x1\r\n'
    expect(regValue(reg, 'AdminOnly')).toBe('0x1')
    expect(regValue('    DisplayVersion    REG_SZ    1.84\r\n', 'DisplayVersion')).toBe('1.84')
    expect(regValue('ERRO: chave não encontrada', 'AdminOnly')).toBeNull()
    const tasks =
      '"System","4","Services","0","148 K"\r\n"ExitLag.exe","18920","Console","1","90.000 K"\r\n"NoPing.exe","1","Console","1","1 K"\r\n"Albion-Online.exe","40108","Console","1","2.000.000 K"\r\n'
    expect(parseTasklist(tasks)).toEqual(['System', 'ExitLag.exe', 'NoPing.exe', 'Albion-Online.exe'])
    expect(toolsIn(parseTasklist(tasks))).toEqual([
      { name: 'ExitLag', kind: 'exitlag' },
      { name: 'NoPing', kind: 'booster' },
    ])
    // ExitLag's service alone is not ExitLag running
    expect(toolsIn(['ExitLagPmService.exe'])).toEqual([])
  })

  it('the adapters that are up, by description, from the registry and the up connection names', () => {
    const cls = 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e972-e325-11ce-bfc1-08002be10318}'
    const net = 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Network\\{4D36E972-E325-11CE-BFC1-08002BE10318}'
    const descs = `\r\n${cls}\\0001\r\n    DriverDesc    REG_SZ    Realtek PCIe GbE Family Controller\r\n\r\n${cls}\\0007\r\n    DriverDesc    REG_SZ    Wintun Userspace Tunnel\r\n\r\n${cls}\\0009\r\n    DriverDesc    REG_SZ    Intel(R) Wi-Fi 6 AX200 160MHz\r\n`
    const ids = `\r\n${cls}\\0001\r\n    NetCfgInstanceId    REG_SZ    {9FA08F28-42C9-4F35-A380-BB5E0E028BA5}\r\n\r\n${cls}\\0007\r\n    NetCfgInstanceId    REG_SZ    {aaaa0000-0000-0000-0000-000000000001}\r\n\r\n${cls}\\0009\r\n    NetCfgInstanceId    REG_SZ    {177FFFFA-2A23-42C7-BBB0-E36A1EFC54AA}\r\n`
    // the names as reg prints them in a Portuguese console (cp850): "Conexão" comes out as "Conex\xc6o"
    const names = `\r\n${net}\\{9FA08F28-42C9-4F35-A380-BB5E0E028BA5}\\Connection\r\n    Name    REG_SZ    Ethernet\r\n\r\n${net}\\{AAAA0000-0000-0000-0000-000000000001}\\Connection\r\n    Name    REG_SZ    Conex\xc6o VPN\r\n\r\n${net}\\{177FFFFA-2A23-42C7-BBB0-E36A1EFC54AA}\\Connection\r\n    Name    REG_SZ    Wi-Fi\r\n\r\n${net}\\{BBBB0000-0000-0000-0000-000000000002}\\Connection\r\n    Name    REG_SZ    NordLynx\r\n`
    expect(upAdapterDescriptions({ descs, ids, names, up: ['Wi-Fi', 'Conexão VPN', 'NordLynx', 'Loopback Pseudo-Interface 1'] })).toEqual([
      'Wintun Userspace Tunnel',
      'Intel(R) Wi-Fi 6 AX200 160MHz',
      'NordLynx',
    ])
  })
})

const probe = (o: Partial<Omit<CheckupProbe, 'npcap'>> & { npcap?: Partial<CheckupProbe['npcap']> } = {}): CheckupProbe => ({
  at: 0,
  windows: true,
  gameRunning: true,
  tools: [],
  vpnAdapters: [],
  ...o,
  npcap: { installed: true, running: true, adminOnly: false, version: '1.84', ...o.npcap },
})

const state = (
  o: {
    capture?: Partial<AppState['capture']>
    account?: AppState['account']
    update?: AppState['update']['state']
    server?: AppState['server']
  } = {},
): AppState =>
  ({
    server: o.server ?? 'online',
    serverError: null,
    account: o.account === undefined ? { name: 'caller', avatarUrl: null } : o.account,
    signingIn: false,
    update: { state: o.update ?? { kind: 'current' }, current: '0.7.1', progress: null, error: null },
    capture: {
      status: 'recording',
      helper: 'capturing',
      iface: 'Wi-Fi',
      error: null,
      packets: 1200,
      character: { name: 'Eu', guild: 'SLICED', alliance: '' },
      cluster: '4314',
      clusterName: 'Avalanche Ravine',
      ...o.capture,
    },
  }) as unknown as AppState

const step = (p: CheckupProbe, s: AppState, id: string) => checkupSteps(p, s).find((x) => x.id === id)

describe('checkup steps', () => {
  it('all good: every step ok and the verdict says it records', () => {
    const steps = checkupSteps(probe(), state())
    expect(steps.map((x) => x.status)).toEqual(Array(9).fill('ok'))
    expect(checkupVerdict(steps)).toEqual({ status: 'ok', title: 'Tudo certo: o app está gravando' })
  })

  it('Npcap missing with the game open: one problem, the install waits for the game to close', () => {
    const p = probe({ npcap: { installed: false, running: false, version: null } })
    const s = state({ capture: { status: 'noCapture', helper: 'error', error: 'Npcap não encontrado.', character: null } })
    const npcap = step(p, s, 'npcap')
    expect(npcap?.status).toBe('bad')
    expect(npcap?.action).toEqual({ act: 'npcap-install', label: 'Feche o Albion para instalar', disabled: true })
    expect(npcap?.detail.join(' ')).toMatch(/Feche o Albion antes/)
    // the capture and the traffic wait for Npcap: one cause, one problem
    expect(step(p, s, 'capture')?.status).toBe('wait')
    expect(step(p, s, 'traffic')?.status).toBe('wait')
    expect(checkupVerdict(checkupSteps(p, s)).title).toBe('1 problema impede a gravação')
    // with the game closed the button is free
    expect(step({ ...p, gameRunning: false }, s, 'npcap')?.action).toEqual({
      act: 'npcap-install',
      label: 'Instalar o Npcap',
      disabled: false,
    })
  })

  it('Npcap for administrators only, or stopped: reinstall', () => {
    const s = state({ capture: { status: 'noCapture', helper: 'error', character: null } })
    const admin = step(probe({ gameRunning: false, npcap: { adminOnly: true } }), s, 'npcap')
    expect(admin?.status).toBe('bad')
    expect(admin?.detail.join(' ')).toMatch(/desmarque "Restrict Npcap/)
    expect(admin?.action?.label).toBe('Reinstalar o Npcap')
    expect(step(probe({ gameRunning: false, npcap: { running: false } }), s, 'npcap')?.summary).toBe('O Npcap está instalado, mas parado.')
  })

  it('a capture that listens proves Npcap works, whatever the probe read', () => {
    expect(step(probe({ npcap: { installed: false, running: false, version: null } }), state(), 'npcap')?.status).toBe('ok')
  })

  it('ExitLag works (with how to use it); NoPing does not; a VPN is a warning', () => {
    const exitlag = step(probe({ tools: [{ name: 'ExitLag', kind: 'exitlag' }] }), state(), 'tools')
    expect(exitlag?.status).toBe('ok')
    expect(exitlag?.detail.join(' ')).toMatch(/ANTES de abrir o jogo/)
    const blind = state({ capture: { status: 'noTraffic', helper: 'searching', character: null } })
    const noping = probe({ tools: [{ name: 'NoPing', kind: 'booster' }] })
    expect(step(noping, blind, 'tools')?.status).toBe('bad')
    expect(step(noping, blind, 'traffic')?.detail).toEqual(['Feche NoPing e abra o Albion de novo.'])
    expect(step(probe({ vpnAdapters: ['NordLynx Tunnel'] }), state(), 'tools')?.status).toBe('warn')
  })

  it('no alarm while the capture is still finding the game: a problem only after the grace time', () => {
    const blind = state({ capture: { status: 'noTraffic', helper: 'searching', character: null } })
    expect(step(probe(), blind, 'traffic')?.status).toBe('bad')
    const early = checkupSteps(probe(), blind, { blindForMs: 3000 })
    expect(early.find((x) => x.id === 'traffic')).toMatchObject({ status: 'wait', summary: 'Procurando o jogo na rede…' })
    expect(checkupVerdict(early).status).not.toBe('bad')
    expect(checkupSteps(probe(), blind, { blindForMs: 30_000 }).find((x) => x.id === 'traffic')?.status).toBe('bad')
  })

  it('no traffic with ExitLag on: reopen the game (the route was turned on with the game open)', () => {
    const blind = state({ capture: { status: 'noTraffic', helper: 'searching', character: null } })
    const t = step(probe({ tools: [{ name: 'ExitLag', kind: 'exitlag' }] }), blind, 'traffic')
    expect(t?.status).toBe('bad')
    expect(t?.detail[0]).toMatch(/feche e abra o Albion de novo/)
  })

  it('recording without the character: change map; signed out: sign in; game closed: wait for it', () => {
    expect(step(probe(), state({ capture: { character: null } }), 'character')?.status).toBe('warn')
    const account = step(probe(), state({ account: null }), 'account')
    expect(account?.status).toBe('warn')
    expect(account?.action?.act).toBe('sign-in')
    const closed = checkupSteps(
      probe({ gameRunning: false }),
      state({ capture: { status: 'outOfGame', helper: 'searching', character: null } }),
    )
    expect(closed.find((x) => x.id === 'game')?.status).toBe('wait')
    expect(closed.find((x) => x.id === 'capture')?.status).toBe('ok')
    expect(checkupVerdict(closed).title).toBe('Tudo pronto: abra o Albion para terminar a checagem')
  })

  it('the version: required blocks, available warns, both with the update button', () => {
    const v = { latest: '0.8.0', minimum: '0.8.0', notes: '', downloadUrl: '' }
    expect(step(probe(), state({ update: { kind: 'required', version: v } }), 'version')).toMatchObject({
      status: 'bad',
      action: { act: 'update' },
    })
    expect(step(probe(), state({ update: { kind: 'available', version: v } }), 'version')).toMatchObject({
      status: 'warn',
      action: { act: 'update' },
    })
  })
})
