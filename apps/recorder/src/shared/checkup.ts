// The app's checkup (Diagnóstico): what the PC must have for the app to record, step by step. The main
// process probes the PC (main/checkup.ts); this turns a probe plus the app's state into the steps the
// window shows, with what to do for each problem. Pure, so every case is tested (test/checkup.test.ts).

import type { AppState } from './api'
import { t } from './i18n'

/** What the main process found on the PC. */
export interface CheckupProbe {
  at: number
  /** The capture only works on Windows (Npcap). */
  windows: boolean
  npcap: {
    /** Its library is on disk (System32\Npcap\wpcap.dll). */
    installed: boolean
    /** The capture could open it: false when it is stopped or restricted to administrators. */
    running: boolean
  }
  gameRunning: boolean
  /** Ping boosters and VPN programs open (KNOWN_TOOLS). */
  tools: Tool[]
  /** Network adapters of a VPN that are up (their description). */
  vpnAdapters: string[]
}

export interface Tool {
  name: string
  /** exitlag: the app reads its tunnel; warp: its adapter carries the game in the clear; booster/vpn: not (yet). */
  kind: 'exitlag' | 'warp' | 'booster' | 'vpn'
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
  { match: /^warp-svc/, name: 'Cloudflare WARP', kind: 'warp' },
]

/** Adapter descriptions of VPNs (a VPN without its program open, or one not in KNOWN_TOOLS). Not Cloudflare WARP's
 * ("Cloudflare WARP Interface Tunnel"): the app reads the game on it. */
export const VPN_ADAPTER =
  /TAP-Windows|Wintun|WireGuard|OpenVPN|NordLynx|ProtonVPN|Mullvad|Surfshark|ExpressVPN|Windscribe|TunnelBear|Hotspot Shield|Private Internet Access|CyberGhost/i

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

/**
 * The capture needs a few seconds to find the game after the app or the game opens: "no traffic" is a
 * problem only after this long with the game open and nothing seen.
 */
export const BLIND_GRACE_MS = 25_000

/** `blindForMs`: how long the game has been open without the app seeing it (window's clock). */
export function checkupSteps(p: CheckupProbe, s: AppState, o: { blindForMs?: number } = {}): CheckStep[] {
  const cap = s.capture
  const unsupported = p.tools.filter((t) => t.kind === 'booster' || t.kind === 'vpn')
  const exitlag = p.tools.some((t) => t.kind === 'exitlag')
  // warp-svc runs whenever WARP is installed, on or off: it works either way
  const warp = p.tools.some((t) => t.kind === 'warp')
  // a capture that is listening proves Npcap works, whatever the probe read (a registry it could not read…)
  const capturing = cap.helper === 'capturing'
  const npcapOk = capturing || (p.npcap.installed && p.npcap.running)
  const steps: CheckStep[] = []

  // 1. Npcap: the driver that lets the app see the game's traffic
  const closeGame = p.gameRunning
    ? [
        t(
          'Feche o Albion antes: a instalação reinicia a rede por alguns segundos e derrubaria o jogo. O botão libera quando o jogo fechar.',
        ),
      ]
    : []
  const install = (label: string) => ({
    act: 'npcap-install',
    label: p.gameRunning ? t('Feche o Albion para instalar') : label,
    disabled: p.gameRunning,
  })
  if (!p.windows) {
    steps.push({ id: 'npcap', title: 'Npcap', status: 'info', summary: t('A captura só funciona no Windows.'), detail: [] })
  } else if (npcapOk) {
    steps.push({
      id: 'npcap',
      title: 'Npcap',
      status: 'ok',
      summary: t('Npcap instalado e ativo.'),
      detail: [],
    })
  } else if (!p.npcap.installed) {
    steps.push({
      id: 'npcap',
      title: 'Npcap',
      status: 'bad',
      summary: t('O Npcap não está instalado. Sem ele o app não enxerga o jogo.'),
      detail: [
        t(
          'O Npcap é o programa gratuito que deixa o app escutar o tráfego do jogo (o mesmo que os damage meters usam). O app só escuta: não mexe no jogo nem envia nada a ele.',
        ),
        ...closeGame,
        t(
          'O app abre no navegador o download do instalador oficial (npcap.com). Abra o arquivo baixado, aceite o aviso do Windows e mantenha as opções padrão.',
        ),
        t('Não marque "Restrict Npcap driver\'s access to Administrators only".'),
      ],
      action: install(t('Instalar o Npcap')),
    })
  } else {
    // installed, but the capture cannot open it: stopped, or restricted to administrators
    steps.push({
      id: 'npcap',
      title: 'Npcap',
      status: 'bad',
      summary: t('O Npcap está instalado, mas o app não consegue usar.'),
      detail: [
        t('Reinicie o PC. Se continuar, reinstale o Npcap.'),
        ...closeGame,
        t('Reinstale o Npcap e, na tela de opções, desmarque "Restrict Npcap driver\'s access to Administrators only".'),
      ],
      action: install(t('Reinstalar o Npcap')),
    })
  }

  // 2. The capture: the app's helper listening to the network
  if (p.windows && !npcapOk) {
    // one cause, one problem: the steps that depend on Npcap wait for it
    steps.push({
      id: 'capture',
      title: t('Captura'),
      status: 'wait',
      summary: t('Espera o Npcap: começa sozinha depois de instalado.'),
      detail: [],
    })
  } else if (cap.helper === 'error') {
    steps.push({
      id: 'capture',
      title: t('Captura'),
      status: 'bad',
      summary: t('A captura não iniciou.'),
      detail: [...(cap.error ? [cap.error] : []), t('Feche o app pela bandeja (Sair) e abra de novo. Se continuar, reinstale o Npcap.')],
    })
  } else if (cap.helper === 'capturing') {
    steps.push({
      id: 'capture',
      title: t('Captura'),
      status: 'ok',
      summary: cap.iface ? t('Escutando a placa {iface}.', { iface: cap.iface }) : t('Escutando a rede.'),
      detail: [],
    })
  } else if (cap.helper === 'searching') {
    steps.push({
      id: 'capture',
      title: t('Captura'),
      status: p.gameRunning ? 'wait' : 'ok',
      summary: p.gameRunning ? t('Procurando o jogo nas placas de rede…') : t('Pronta: começa sozinha quando o jogo abrir.'),
      detail: [],
    })
  } else {
    steps.push({ id: 'capture', title: t('Captura'), status: 'wait', summary: t('Iniciando…'), detail: [] })
  }

  // 3. The game
  steps.push(
    p.gameRunning
      ? { id: 'game', title: 'Albion Online', status: 'ok', summary: t('O jogo está aberto.'), detail: [] }
      : {
          id: 'game',
          title: 'Albion Online',
          status: 'wait',
          summary: t('O jogo está fechado.'),
          detail: [t('Abra o Albion e entre no personagem: os próximos passos dependem do jogo aberto.')],
        },
  )

  // 4. Ping boosters and VPNs: they change where the game's traffic goes
  if (unsupported.length) {
    const names = unsupported.map((t) => t.name).join(', ')
    steps.push({
      id: 'tools',
      title: t('ExitLag, NoPing e VPN'),
      status: 'bad',
      summary:
        unsupported.length === 1
          ? t('{names} está aberto: o app ainda não lê o jogo por dentro dele.', { names })
          : t('{names} estão abertos: o app ainda não lê o jogo por dentro deles.', { names }),
      detail: [
        t('Feche {names} durante as lutas (pela bandeja do Windows também) e abra o Albion de novo.', { names }),
        t('O ExitLag e o Cloudflare WARP funcionam com o app: se precisa de um, use um deles.'),
      ],
    })
  } else if (p.vpnAdapters.length) {
    steps.push({
      id: 'tools',
      title: t('ExitLag, NoPing e VPN'),
      status: 'warn',
      summary: t('Há uma VPN ligada ({name}).', { name: p.vpnAdapters[0] ?? '' }),
      detail: [
        t('Se o jogo passa por ela, o app não vê a luta. Se o passo "Tráfego do jogo" falhar, desligue a VPN e abra o Albion de novo.'),
      ],
    })
  } else if (exitlag || warp) {
    steps.push({
      id: 'tools',
      title: t('ExitLag, NoPing e VPN'),
      status: 'ok',
      summary: exitlag ? t('ExitLag aberto: funciona com o app.') : t('Cloudflare WARP: funciona com o app.'),
      detail: [
        ...(exitlag
          ? [
              t('Ative a rota do Albion no ExitLag ANTES de abrir o jogo.'),
              t('Se ligar o ExitLag com o jogo aberto, feche e abra o Albion de novo.'),
            ]
          : []),
        ...(warp ? [t('Ligue o WARP antes de abrir o jogo.')] : []),
      ],
    })
  } else {
    steps.push({ id: 'tools', title: t('ExitLag, NoPing e VPN'), status: 'ok', summary: t('Nenhum aberto: conexão direta.'), detail: [] })
  }

  // 5. The game's traffic reaching the app
  if (!p.gameRunning) {
    steps.push({ id: 'traffic', title: t('Tráfego do jogo'), status: 'wait', summary: t('Esperando o jogo abrir.'), detail: [] })
  } else if (cap.status === 'recording') {
    steps.push({
      id: 'traffic',
      title: t('Tráfego do jogo'),
      status: 'ok',
      // no packet count: a six-digit number reads as the app filling the disk
      summary: t('O app está vendo o jogo e recebendo os dados da luta.'),
      detail: [],
    })
  } else if (cap.status === 'outdated') {
    steps.push({
      id: 'traffic',
      title: t('Tráfego do jogo'),
      status: 'bad',
      summary: t('O jogo mudou e o app não entende mais os dados.'),
      detail: [t('Atualize o app (passo "Versão do app").')],
    })
  } else if (p.windows && !npcapOk) {
    steps.push({ id: 'traffic', title: t('Tráfego do jogo'), status: 'wait', summary: t('Espera o Npcap.'), detail: [] })
  } else if (cap.status === 'noCapture') {
    steps.push({
      id: 'traffic',
      title: t('Tráfego do jogo'),
      status: 'bad',
      summary: t('O app não consegue escutar a rede.'),
      detail: [t('Resolva o passo "Captura".')],
    })
  } else if ((o.blindForMs ?? Number.POSITIVE_INFINITY) < BLIND_GRACE_MS) {
    steps.push({ id: 'traffic', title: t('Tráfego do jogo'), status: 'wait', summary: t('Procurando o jogo na rede…'), detail: [] })
  } else {
    steps.push({
      id: 'traffic',
      title: t('Tráfego do jogo'),
      status: 'bad',
      summary: t('O jogo está aberto, mas o app não vê os pacotes.'),
      detail: unsupported.length
        ? [t('Feche {names} e abra o Albion de novo.', { names: unsupported.map((x) => x.name).join(', ') })]
        : [
            ...(exitlag
              ? [t('ExitLag ligado com o jogo já aberto não passa a luta pelo caminho certo: feche e abra o Albion de novo.')]
              : []),
            ...(p.vpnAdapters.length ? [t('Desligue a VPN e abra o Albion de novo.')] : []),
            t('Entre no personagem (na tela de login ainda não há jogo para ver).'),
            t('Se nada resolver, feche o app pela bandeja (Sair) e abra de novo.'),
          ],
    })
  }

  // 6. The character: the game names it on entering a map
  if (cap.character) {
    const who = cap.character
    steps.push({
      id: 'character',
      title: t('Personagem'),
      status: 'ok',
      summary: `${who.name}${who.guild ? ` · ${who.guild}` : ''}${cap.clusterName ? ` · ${cap.clusterName}` : ''}`,
      detail: [],
    })
  } else if (p.gameRunning && cap.status === 'recording') {
    steps.push({
      id: 'character',
      title: t('Personagem'),
      status: 'warn',
      summary: t('O app ainda não sabe qual é o seu personagem.'),
      detail: [
        t(
          'O jogo só diz quem você é ao entrar num mapa: troque de mapa (passe por um portal, entre numa casa ou ilha) ou relogue o personagem.',
        ),
      ],
    })
  } else {
    steps.push({ id: 'character', title: t('Personagem'), status: 'wait', summary: t('Aparece quando o app vir o jogo.'), detail: [] })
  }

  // 7. The account: needed to send fights
  steps.push(
    s.account
      ? {
          id: 'account',
          title: t('Conta do Discord'),
          status: 'ok',
          summary: t('Conectado como {name}.', { name: s.account.name }),
          detail: [],
        }
      : {
          id: 'account',
          title: t('Conta do Discord'),
          status: 'warn',
          summary: t('Você não entrou com o Discord.'),
          detail: [t('Sem login a gravação fica só neste PC: entre para enviar as lutas.')],
          action: { act: 'sign-in', label: s.signingIn ? t('Continue no navegador…') : t('Entrar com Discord'), disabled: s.signingIn },
        },
  )

  // 8. The server
  if (s.server === 'unconfigured') {
    steps.push({ id: 'server', title: t('Servidor'), status: 'info', summary: t('Versão de desenvolvimento, sem servidor.'), detail: [] })
  } else if (s.server === 'error') {
    steps.push({
      id: 'server',
      title: t('Servidor'),
      status: 'bad',
      summary: t('Sem conexão com o servidor.'),
      detail: [
        ...(s.serverError ? [s.serverError] : []),
        t('Confira a internet. A gravação continua salva no PC e sobe quando a conexão voltar.'),
      ],
    })
  } else {
    steps.push({ id: 'server', title: t('Servidor'), status: 'ok', summary: t('Conectado.'), detail: [] })
  }

  // 9. The app's version
  const u = s.update.state
  if (u.kind === 'required') {
    steps.push({
      id: 'version',
      title: t('Versão do app'),
      status: 'bad',
      summary: t('A versão {current} não grava mais: atualize para a {latest}.', { current: s.update.current, latest: u.version.latest }),
      detail: [],
      action: { act: 'update', label: t('Atualizar agora') },
    })
  } else if (u.kind === 'available') {
    steps.push({
      id: 'version',
      title: t('Versão do app'),
      status: 'warn',
      summary: t('Versão {latest} disponível (você tem a {current}).', { latest: u.version.latest, current: s.update.current }),
      detail: [],
      action: { act: 'update', label: t('Atualizar agora') },
    })
  } else {
    steps.push({
      id: 'version',
      title: t('Versão do app'),
      status: 'ok',
      summary: t('Versão {current}.', { current: s.update.current }),
      detail: [],
    })
  }
  return steps
}

/** The headline of a checkup: everything fine, waiting for the game, or how many problems. */
export function checkupVerdict(steps: CheckStep[]): { status: StepStatus; title: string } {
  const bad = steps.filter((x) => x.status === 'bad').length
  const warn = steps.filter((x) => x.status === 'warn').length
  if (bad)
    return { status: 'bad', title: bad === 1 ? t('1 problema impede a gravação') : t('{n} problemas impedem a gravação', { n: bad }) }
  if (steps.some((x) => x.id === 'game' && x.status === 'wait'))
    return { status: 'wait', title: t('Tudo pronto: abra o Albion para terminar a checagem') }
  if (warn)
    return {
      status: 'warn',
      title: warn === 1 ? t('Gravando, com 1 ponto de atenção') : t('Gravando, com {n} pontos de atenção', { n: warn }),
    }
  if (steps.some((x) => x.status === 'wait')) return { status: 'wait', title: t('Quase lá…') }
  return { status: 'ok', title: t('Tudo certo: o app está gravando') }
}
