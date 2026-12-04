// The app's checkup (Diagnóstico): what the PC must have for the app to record, step by step. The main
// process probes the PC (main/checkup.ts); this turns a probe plus the app's state into the steps the
// window shows, with what to do for each problem. Pure, so every case is tested (test/checkup.test.ts).

import type { AppState } from './api'

/** What the main process found on the PC. */
export interface CheckupProbe {
  at: number
  /** The capture only works on Windows (Npcap). */
  windows: boolean
  npcap: {
    installed: boolean
    /** The driver service is running. */
    running: boolean
    /** Installed with "Restrict Npcap driver's access to Administrators only": the app cannot capture. */
    adminOnly: boolean
    version: string | null
  }
  gameRunning: boolean
  /** Ping boosters and VPN programs open (KNOWN_TOOLS). */
  tools: Tool[]
  /** Network adapters of a VPN that are up (their description). */
  vpnAdapters: string[]
}

export interface Tool {
  name: string
  /** exitlag: the app reads its tunnel; booster/vpn: not (yet). */
  kind: 'exitlag' | 'booster' | 'vpn'
}

/** Process names (lowercase) of the tools that change where the game's traffic goes. */
export const KNOWN_TOOLS: { match: RegExp; name: string; kind: Tool['kind'] }[] = [
  { match: /^exitlag\.exe$/, name: 'ExitLag', kind: 'exitlag' },
  { match: /^noping/, name: 'NoPing', kind: 'booster' },
  { match: /^wtfast/, name: 'WTFast', kind: 'booster' },
  { match: /^gearup/, name: 'GearUP', kind: 'booster' },
  { match: /^mudfish/, name: 'Mudfish', kind: 'booster' },
  { match: /^lagofast/, name: 'LagoFast', kind: 'booster' },
  { match: /^nordvpn/, name: 'NordVPN', kind: 'vpn' },
  { match: /^protonvpn/, name: 'Proton VPN', kind: 'vpn' },
  { match: /^expressvpn/, name: 'ExpressVPN', kind: 'vpn' },
  { match: /^surfshark/, name: 'Surfshark', kind: 'vpn' },
  { match: /^windscribe/, name: 'Windscribe', kind: 'vpn' },
  { match: /^cyberghost/, name: 'CyberGhost', kind: 'vpn' },
  { match: /^mullvad/, name: 'Mullvad', kind: 'vpn' },
  { match: /^openvpn/, name: 'OpenVPN', kind: 'vpn' },
  { match: /^wireguard/, name: 'WireGuard', kind: 'vpn' },
  { match: /^warp-svc/, name: 'Cloudflare WARP', kind: 'vpn' },
]

/** Adapter descriptions of VPNs (a VPN without its program open, or one not in KNOWN_TOOLS). */
export const VPN_ADAPTER =
  /TAP-Windows|Wintun|WireGuard|OpenVPN|NordLynx|ProtonVPN|Mullvad|Surfshark|ExpressVPN|Windscribe|Cloudflare WARP|TunnelBear|Hotspot Shield|Private Internet Access|CyberGhost/i

export function toolsIn(processes: string[]): Tool[] {
  const out = new Map<string, Tool>()
  for (const p of processes) {
    const t = KNOWN_TOOLS.find((k) => k.match.test(p.toLowerCase()))
    if (t) out.set(t.name, { name: t.name, kind: t.kind })
  }
  return [...out.values()]
}

export type StepStatus = 'ok' | 'warn' | 'bad' | 'wait' | 'info'

export interface CheckStep {
  id: 'npcap' | 'capture' | 'game' | 'tools' | 'traffic' | 'character' | 'account' | 'server' | 'version'
  title: string
  status: StepStatus
  summary: string
  /** What to do, one line each (shown for problems). */
  detail: string[]
  action?: { act: string; label: string; disabled?: boolean }
}

/** Npcap's install page, when the app cannot run the installer itself. */
export const NPCAP_PAGE = 'https://npcap.com/#download'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * The capture needs a few seconds to find the game after the app or the game opens: "no traffic" is a
 * problem only after this long with the game open and nothing seen.
 */
export const BLIND_GRACE_MS = 25_000

/** `blindForMs`: how long the game has been open without the app seeing it (window's clock). */
export function checkupSteps(p: CheckupProbe, s: AppState, o: { blindForMs?: number } = {}): CheckStep[] {
  const cap = s.capture
  const unsupported = p.tools.filter((t) => t.kind !== 'exitlag')
  const exitlag = p.tools.some((t) => t.kind === 'exitlag')
  // a capture that is listening proves Npcap works, whatever the probe read (a registry it could not read…)
  const capturing = cap.helper === 'capturing'
  const npcapOk = capturing || (p.npcap.installed && p.npcap.running && !p.npcap.adminOnly)
  const steps: CheckStep[] = []

  // 1. Npcap: the driver that lets the app see the game's traffic
  const closeGame = p.gameRunning
    ? ['Feche o Albion antes: a instalação reinicia a rede por alguns segundos e derrubaria o jogo. O botão libera quando o jogo fechar.']
    : []
  const install = (label: string) => ({
    act: 'npcap-install',
    label: p.gameRunning ? 'Feche o Albion para instalar' : label,
    disabled: p.gameRunning,
  })
  if (!p.windows) {
    steps.push({ id: 'npcap', title: 'Npcap', status: 'info', summary: 'A captura só funciona no Windows.', detail: [] })
  } else if (npcapOk) {
    steps.push({
      id: 'npcap',
      title: 'Npcap',
      status: 'ok',
      summary: `Npcap${p.npcap.version ? ` ${p.npcap.version}` : ''} instalado e ativo.`,
      detail: [],
    })
  } else if (!p.npcap.installed) {
    steps.push({
      id: 'npcap',
      title: 'Npcap',
      status: 'bad',
      summary: 'O Npcap não está instalado. Sem ele o app não enxerga o jogo.',
      detail: [
        'O Npcap é o programa gratuito que deixa o app escutar o tráfego do jogo (o mesmo que os damage meters usam). O app só escuta: não mexe no jogo nem envia nada a ele.',
        ...closeGame,
        'O app baixa o instalador oficial (npcap.com), confere a assinatura e abre. Aceite o aviso do Windows e mantenha as opções padrão.',
        'Não marque "Restrict Npcap driver\'s access to Administrators only".',
      ],
      action: install('Instalar o Npcap'),
    })
  } else if (p.npcap.adminOnly) {
    steps.push({
      id: 'npcap',
      title: 'Npcap',
      status: 'bad',
      summary: 'O Npcap foi instalado só para administradores: o app não consegue usar.',
      detail: [...closeGame, 'Reinstale o Npcap e, na tela de opções, desmarque "Restrict Npcap driver\'s access to Administrators only".'],
      action: install('Reinstalar o Npcap'),
    })
  } else {
    steps.push({
      id: 'npcap',
      title: 'Npcap',
      status: 'bad',
      summary: 'O Npcap está instalado, mas parado.',
      detail: ['Reinicie o PC. Se continuar parado, reinstale o Npcap.', ...closeGame],
      action: install('Reinstalar o Npcap'),
    })
  }

  // 2. The capture: the app's helper listening to the network
  if (p.windows && !npcapOk) {
    // one cause, one problem: the steps that depend on Npcap wait for it
    steps.push({
      id: 'capture',
      title: 'Captura',
      status: 'wait',
      summary: 'Espera o Npcap: começa sozinha depois de instalado.',
      detail: [],
    })
  } else if (cap.helper === 'error') {
    steps.push({
      id: 'capture',
      title: 'Captura',
      status: 'bad',
      summary: 'A captura não iniciou.',
      detail: [...(cap.error ? [cap.error] : []), 'Feche o app pela bandeja (Sair) e abra de novo. Se continuar, reinstale o Npcap.'],
    })
  } else if (cap.helper === 'capturing') {
    steps.push({
      id: 'capture',
      title: 'Captura',
      status: 'ok',
      summary: `Escutando ${cap.iface ? `a placa ${cap.iface}` : 'a rede'}.`,
      detail: [],
    })
  } else if (cap.helper === 'searching') {
    steps.push({
      id: 'capture',
      title: 'Captura',
      status: p.gameRunning ? 'wait' : 'ok',
      summary: p.gameRunning ? 'Procurando o jogo nas placas de rede…' : 'Pronta: começa sozinha quando o jogo abrir.',
      detail: [],
    })
  } else {
    steps.push({ id: 'capture', title: 'Captura', status: 'wait', summary: 'Iniciando…', detail: [] })
  }

  // 3. The game
  steps.push(
    p.gameRunning
      ? { id: 'game', title: 'Albion Online', status: 'ok', summary: 'O jogo está aberto.', detail: [] }
      : {
          id: 'game',
          title: 'Albion Online',
          status: 'wait',
          summary: 'O jogo está fechado.',
          detail: ['Abra o Albion e entre no personagem: os próximos passos dependem do jogo aberto.'],
        },
  )

  // 4. Ping boosters and VPNs: they change where the game's traffic goes
  if (unsupported.length) {
    const names = unsupported.map((t) => t.name).join(', ')
    steps.push({
      id: 'tools',
      title: 'ExitLag, NoPing e VPN',
      status: 'bad',
      summary: `${names} ${unsupported.length === 1 ? 'está aberto' : 'estão abertos'}: o app ainda não lê o jogo por dentro ${unsupported.length === 1 ? 'dele' : 'deles'}.`,
      detail: [
        `Feche ${names} durante as lutas (pela bandeja do Windows também) e abra o Albion de novo.`,
        'O ExitLag funciona com o app: se precisa de um, use ele.',
      ],
    })
  } else if (p.vpnAdapters.length) {
    steps.push({
      id: 'tools',
      title: 'ExitLag, NoPing e VPN',
      status: 'warn',
      summary: `Há uma VPN ligada (${p.vpnAdapters[0]}).`,
      detail: [
        'Se o jogo passa por ela, o app não vê a luta. Se o passo "Tráfego do jogo" falhar, desligue a VPN e abra o Albion de novo.',
      ],
    })
  } else if (exitlag) {
    steps.push({
      id: 'tools',
      title: 'ExitLag, NoPing e VPN',
      status: 'ok',
      summary: 'ExitLag aberto: funciona com o app.',
      detail: [
        'Ative a rota do Albion no ExitLag ANTES de abrir o jogo.',
        'Se ligar o ExitLag com o jogo aberto, feche e abra o Albion de novo.',
      ],
    })
  } else {
    steps.push({ id: 'tools', title: 'ExitLag, NoPing e VPN', status: 'ok', summary: 'Nenhum aberto: conexão direta.', detail: [] })
  }

  // 5. The game's traffic reaching the app
  if (!p.gameRunning) {
    steps.push({ id: 'traffic', title: 'Tráfego do jogo', status: 'wait', summary: 'Esperando o jogo abrir.', detail: [] })
  } else if (cap.status === 'recording') {
    steps.push({
      id: 'traffic',
      title: 'Tráfego do jogo',
      status: 'ok',
      // no packet count: a six-digit number reads as the app filling the disk
      summary: 'O app está vendo o jogo e recebendo os dados da luta.',
      detail: [],
    })
  } else if (cap.status === 'outdated') {
    steps.push({
      id: 'traffic',
      title: 'Tráfego do jogo',
      status: 'bad',
      summary: 'O jogo mudou e o app não entende mais os dados.',
      detail: ['Atualize o app (passo "Versão do app").'],
    })
  } else if (p.windows && !npcapOk) {
    steps.push({ id: 'traffic', title: 'Tráfego do jogo', status: 'wait', summary: 'Espera o Npcap.', detail: [] })
  } else if (cap.status === 'noCapture') {
    steps.push({
      id: 'traffic',
      title: 'Tráfego do jogo',
      status: 'bad',
      summary: 'O app não consegue escutar a rede.',
      detail: ['Resolva o passo "Captura".'],
    })
  } else if ((o.blindForMs ?? Number.POSITIVE_INFINITY) < BLIND_GRACE_MS) {
    steps.push({ id: 'traffic', title: 'Tráfego do jogo', status: 'wait', summary: 'Procurando o jogo na rede…', detail: [] })
  } else {
    steps.push({
      id: 'traffic',
      title: 'Tráfego do jogo',
      status: 'bad',
      summary: 'O jogo está aberto, mas o app não vê os pacotes.',
      detail: unsupported.length
        ? [`Feche ${unsupported.map((t) => t.name).join(', ')} e abra o Albion de novo.`]
        : [
            ...(exitlag ? ['ExitLag ligado com o jogo já aberto não passa a luta pelo caminho certo: feche e abra o Albion de novo.'] : []),
            ...(p.vpnAdapters.length ? ['Desligue a VPN e abra o Albion de novo.'] : []),
            'Entre no personagem (na tela de login ainda não há jogo para ver).',
            'Se nada resolver, feche o app pela bandeja (Sair) e abra de novo.',
          ],
    })
  }

  // 6. The character: the game names it on entering a map
  if (cap.character) {
    const who = cap.character
    steps.push({
      id: 'character',
      title: 'Personagem',
      status: 'ok',
      summary: `${who.name}${who.guild ? ` · ${who.guild}` : ''}${cap.clusterName ? ` · ${cap.clusterName}` : ''}`,
      detail: [],
    })
  } else if (p.gameRunning && cap.status === 'recording') {
    steps.push({
      id: 'character',
      title: 'Personagem',
      status: 'warn',
      summary: 'O app ainda não sabe qual é o seu personagem.',
      detail: [
        'O jogo só diz quem você é ao entrar num mapa: troque de mapa (passe por um portal, entre numa casa ou ilha) ou relogue o personagem.',
      ],
    })
  } else {
    steps.push({ id: 'character', title: 'Personagem', status: 'wait', summary: 'Aparece quando o app vir o jogo.', detail: [] })
  }

  // 7. The account: needed to open sessions and send fights
  steps.push(
    s.account
      ? { id: 'account', title: 'Conta do Discord', status: 'ok', summary: `Conectado como ${s.account.name}.`, detail: [] }
      : {
          id: 'account',
          title: 'Conta do Discord',
          status: 'warn',
          summary: 'Você não entrou com o Discord.',
          detail: ['Sem login a gravação fica só neste PC: entre para abrir sessões e enviar as lutas.'],
          action: { act: 'sign-in', label: s.signingIn ? 'Continue no navegador…' : 'Entrar com Discord', disabled: s.signingIn },
        },
  )

  // 8. The server
  if (s.server === 'unconfigured') {
    steps.push({ id: 'server', title: 'Servidor', status: 'info', summary: 'Versão de desenvolvimento, sem servidor.', detail: [] })
  } else if (s.server === 'error') {
    steps.push({
      id: 'server',
      title: 'Servidor',
      status: 'bad',
      summary: 'Sem conexão com o servidor.',
      detail: [
        ...(s.serverError ? [s.serverError] : []),
        'Confira a internet. A gravação continua salva no PC e sobe quando a conexão voltar.',
      ],
    })
  } else {
    steps.push({ id: 'server', title: 'Servidor', status: 'ok', summary: 'Conectado.', detail: [] })
  }

  // 9. The app's version
  const u = s.update.state
  if (u.kind === 'required') {
    steps.push({
      id: 'version',
      title: 'Versão do app',
      status: 'bad',
      summary: `A versão ${s.update.current} não grava mais: atualize para a ${u.version.latest}.`,
      detail: [],
      action: { act: 'update', label: 'Atualizar agora' },
    })
  } else if (u.kind === 'available') {
    steps.push({
      id: 'version',
      title: 'Versão do app',
      status: 'warn',
      summary: `Versão ${u.version.latest} disponível (você tem a ${s.update.current}).`,
      detail: [],
      action: { act: 'update', label: 'Atualizar agora' },
    })
  } else {
    steps.push({ id: 'version', title: 'Versão do app', status: 'ok', summary: `Versão ${s.update.current}.`, detail: [] })
  }
  return steps
}

/** The headline of a checkup: everything fine, waiting for the game, or how many problems. */
export function checkupVerdict(steps: CheckStep[]): { status: StepStatus; title: string } {
  const bad = steps.filter((x) => x.status === 'bad').length
  const warn = steps.filter((x) => x.status === 'warn').length
  if (bad) return { status: 'bad', title: `${plural(bad, 'problema impede', 'problemas impedem')} a gravação` }
  if (steps.some((x) => x.id === 'game' && x.status === 'wait'))
    return { status: 'wait', title: 'Tudo pronto: abra o Albion para terminar a checagem' }
  if (warn) return { status: 'warn', title: `Gravando, com ${plural(warn, 'ponto', 'pontos')} de atenção` }
  if (steps.some((x) => x.status === 'wait')) return { status: 'wait', title: 'Quase lá…' }
  return { status: 'ok', title: 'Tudo certo: o app está gravando' }
}
