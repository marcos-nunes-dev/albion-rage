// The site pages' link pictures as banners, in the home's look (app/imagem: the home, the battles' list,
// the download page): a two-line headline (the second dimmed, as the home's titles), a short line and a
// few chips on the left, a picture of the product on the right bleeding off the edge. A battle's and the
// other data pictures keep their frame (og-card.tsx). Drawn by Satori: flex boxes, absolute positions and
// plain SVG only.

import type { ReactNode } from 'react'
import { NET_CENTER, NET_LINKS, NET_NODES, NET_RECORDERS } from './recorders-net'

export const B = {
  bg: '#08090a',
  panel: '#0f1012',
  surface: '#16181c',
  line: '#24272d',
  text: '#f7f8f8',
  text2: '#b4b8bf',
  text3: '#8a8f98',
  text4: '#62666d',
  primary: '#f5003d',
  red: '#ff5470',
  blue: '#3ea6ff',
  turq: '#2ee6d6',
}

const ICON = 'https://render.albiononline.com/v1/item/'
/** The words' column (wide), and where the picture starts. */
const TEXT = 540
const PICTURE = 640

function Mark({ size, dim = false }: { size: number; dim?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill={dim ? '#7a1430' : B.primary} />
      <path d="M19.8 6.5 9.2 19.2h6.1l-3.1 6.3 10.6-12.7h-6.1Z" fill={B.bg} />
    </svg>
  )
}

export function Banner({
  title,
  line,
  chips,
  children,
}: {
  /** The headline's two lines: the second dimmed. */
  title: [string, string]
  line: string
  chips: string[]
  /** The picture on the right (from x 640 to the edge and past it). */
  children: ReactNode
}) {
  // the headline as large as its longest line lets it stay in its column (Inter bold: ~0.5 em a letter)
  const size = Math.min(76, Math.floor(TEXT / (Math.max(title[0].length, title[1].length) * 0.5)))
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        position: 'relative',
        background: B.bg,
        color: B.text,
        fontFamily: 'Inter',
        overflow: 'hidden',
      }}
    >
      {/* the brand's light behind the picture (an SVG the picture's size: a CSS gradient off the edge comes out cut) */}
      <svg width={1200} height={630} viewBox="0 0 1200 630" aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0 }}>
        <defs>
          <radialGradient id="glow" cx="900" cy="300" r="440" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#f5003d" stopOpacity="0.26" />
            <stop offset="1" stopColor="#f5003d" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="1200" height="630" fill="url(#glow)" />
      </svg>
      <div style={{ position: 'absolute', left: PICTURE, top: 0, width: 1200 - PICTURE, height: 630, display: 'flex' }}>{children}</div>
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', width: TEXT + 64, padding: '56px 0 52px 64px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Mark size={36} />
          <span style={{ fontFamily: 'Inter', fontWeight: 700, fontSize: 26, letterSpacing: -0.5 }}>Albion Rage</span>
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            marginTop: 'auto',
            fontWeight: 700,
            fontSize: size,
            lineHeight: 1.02,
            letterSpacing: -size * 0.04,
          }}
        >
          <span style={{ display: 'flex' }}>{title[0]}</span>
          <span style={{ display: 'flex', color: B.text4 }}>{title[1]}</span>
        </div>
        <span
          style={{ display: 'flex', marginTop: 22, fontSize: 24, lineHeight: 1.4, color: B.text3, fontWeight: 500, maxWidth: TEXT - 20 }}
        >
          {line}
        </span>
        <div style={{ display: 'flex', gap: 10, marginTop: 30 }}>
          {chips.map((c, i) => (
            <span
              key={c}
              style={{
                display: 'flex',
                padding: '8px 16px',
                borderRadius: 999,
                fontSize: 19,
                fontWeight: 700,
                color: i === 0 ? B.bg : B.text2,
                background: i === 0 ? B.text : B.surface,
                border: `1px solid ${i === 0 ? B.text : B.line}`,
              }}
            >
              {c}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/** The home's picture: you recording in the middle, the players around you and the guild's other recorders. */
export function NetPicture({ weapons, you }: { weapons: string[]; you: string }) {
  // the network's middle, cropped to the picture
  const W = 1200 - PICTURE
  const H = 630
  const k = 0.86
  const x0 = NET_CENTER[0] - W / 2 / k + 40
  const y0 = NET_CENTER[1] - H / 2 / k
  const at = (x: number, y: number) => [(x - x0) * k, (y - y0) * k] as const
  const inside = (x: number, y: number) => {
    const [px, py] = at(x, y)
    // none past its left edge, where the words are
    return px > 14 && px < W + 30 && py > -30 && py < H + 30
  }
  const nodes = NET_NODES.filter((n) => inside(n.x, n.y))
  const links = NET_LINKS.filter((l) => inside(...l.a) && inside(...l.b) && l.at >= 0)
  const [cx, cy] = at(NET_CENTER[0], NET_CENTER[1])
  return (
    <div style={{ position: 'relative', display: 'flex', width: W, height: H }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0 }}>
        <circle cx={cx} cy={cy} r={150} fill="none" stroke="rgba(245, 0, 61, 0.35)" strokeWidth={1.5} strokeDasharray="3 7" />
        <circle cx={cx} cy={cy} r={86} fill="rgba(245, 0, 61, 0.08)" stroke="rgba(245, 0, 61, 0.5)" strokeWidth={1.5} />
        {links.map((l) => {
          const [ax, ay] = at(...l.a)
          const [bx, by] = at(...l.b)
          const center = l.a[0] === NET_CENTER[0] && l.a[1] === NET_CENTER[1]
          return (
            <line
              key={`${l.a.join(',')}-${l.b.join(',')}`}
              x1={ax}
              y1={ay}
              x2={bx}
              y2={by}
              stroke={center ? 'rgba(245, 0, 61, 0.75)' : 'rgba(255, 255, 255, 0.16)'}
              strokeWidth={center ? 2 : 1.2}
              strokeDasharray={center ? '6 5' : '2 5'}
            />
          )
        })}
      </svg>
      {nodes.map((n, i) => {
        const [x, y] = at(n.x, n.y)
        const s = Math.round(n.size * k * (n.intro !== undefined ? 1.25 : 1.05))
        const lit = n.by >= 0
        const weapon = weapons[i % weapons.length]
        return (
          <div
            key={`${n.x},${n.y}`}
            style={{
              position: 'absolute',
              left: x - s / 2,
              top: y - s / 2,
              width: s,
              height: s,
              display: 'flex',
              borderRadius: Math.round(s * 0.24),
              border: `2px solid ${!lit ? '#2a2d33' : n.ours ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 84, 112, 0.85)'}`,
              background: B.surface,
              overflow: 'hidden',
              opacity: lit ? 1 : 0.45,
            }}
          >
            {lit && weapon ? (
              // biome-ignore lint/performance/noImgElement: drawn by the image renderer, not a page
              <img
                src={`${ICON}${encodeURIComponent(weapon)}.png?size=64`}
                width={s * 1.3}
                height={s * 1.3}
                style={{ margin: -s * 0.15 }}
                alt=""
              />
            ) : null}
          </div>
        )
      })}
      {NET_RECORDERS.slice(1).map(([rx, ry]) => {
        if (!inside(rx, ry)) return null
        const [x, y] = at(rx, ry)
        return (
          <div key={`${rx},${ry}`} style={{ position: 'absolute', left: x - 17, top: y - 17, display: 'flex' }}>
            <Mark size={34} dim />
          </div>
        )
      })}
      <div style={{ position: 'absolute', left: cx - 36, top: cy - 36, display: 'flex' }}>
        <Mark size={72} />
      </div>
      <span
        style={{
          position: 'absolute',
          left: cx - 120,
          top: cy + 50,
          width: 240,
          display: 'flex',
          justifyContent: 'center',
          fontSize: 19,
          fontWeight: 700,
          color: B.text,
        }}
      >
        {you}
      </span>
    </div>
  )
}

/** A window as the site draws its frames: a title bar, then its rows. */
function Window({ title, children, width }: { title: ReactNode; children: ReactNode; width: number }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width,
        borderRadius: 22,
        border: `1px solid ${B.line}`,
        background: B.panel,
        boxShadow: '0 40px 80px rgba(0, 0, 0, 0.6)',
        padding: 10,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          height: 56,
          padding: '0 16px',
          borderBottom: `1px solid ${B.line}`,
          fontSize: 21,
          fontWeight: 700,
        }}
      >
        {title}
      </div>
      {children}
    </div>
  )
}

/** The battles' picture: the latest fights the killboard confirmed, as the list shows them. */
export function BattlesPicture({
  title,
  count,
  rows,
}: {
  title: string
  count: string
  rows: { key: string; name: string; where: string; players: string; deaths: string }[]
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', paddingLeft: 24, height: '100%' }}>
      <Window
        width={520}
        title={
          <>
            <span style={{ display: 'flex' }}>{title}</span>
            <span style={{ display: 'flex', padding: '2px 10px', borderRadius: 8, background: B.surface, color: B.text3, fontSize: 17 }}>
              {count}
            </span>
          </>
        }
      >
        {rows.map((r, i) => (
          <div
            key={r.key}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 18,
              padding: '16px 16px',
              borderBottom: i < rows.length - 1 ? `1px solid ${B.line}` : 'none',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', width: 290 }}>
              <span style={{ display: 'flex', fontSize: 23, fontWeight: 700 }}>{r.name}</span>
              <span style={{ display: 'flex', fontSize: 18, color: B.text3, marginTop: 2 }}>{r.where}</span>
            </div>
            <span style={{ display: 'flex', width: 70, justifyContent: 'flex-end', fontSize: 23, fontWeight: 700, color: B.blue }}>
              {r.players}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 23, fontWeight: 700, color: B.text }}>
              <span style={{ display: 'flex', width: 8, height: 8, borderRadius: 4, background: B.red }} />
              {r.deaths}
            </span>
          </div>
        ))}
      </Window>
    </div>
  )
}

/** The download page's picture: the app, recording, its fights ready to send. */
export function AppPicture({
  recording,
  fights,
}: {
  recording: string
  fights: { key: string; where: string; when: string; action: string; sent: boolean }[]
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', paddingLeft: 30, height: '100%' }}>
      <Window
        width={510}
        title={
          <>
            <Mark size={26} />
            <span style={{ display: 'flex', flexGrow: 1, whiteSpace: 'nowrap' }}>Albion Rage</span>
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginLeft: 12,
                padding: '5px 12px',
                borderRadius: 999,
                background: 'rgba(245, 0, 61, 0.14)',
                color: B.red,
                fontSize: 17,
              }}
            >
              <span style={{ display: 'flex', width: 9, height: 9, borderRadius: 5, background: B.primary }} />
              {recording}
            </span>
          </>
        }
      >
        {fights.map((f) => (
          <div
            key={f.key}
            style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 16px', borderBottom: `1px solid ${B.line}` }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              <span style={{ display: 'flex', fontSize: 22, fontWeight: 700 }}>{f.where}</span>
              <span style={{ display: 'flex', fontSize: 17, color: B.text3, marginTop: 2 }}>{f.when}</span>
            </div>
            <span
              style={{
                display: 'flex',
                padding: '8px 18px',
                borderRadius: 999,
                fontSize: 18,
                fontWeight: 700,
                color: f.sent ? B.turq : B.bg,
                background: f.sent ? 'rgba(46, 230, 214, 0.12)' : B.text,
              }}
            >
              {f.action}
            </span>
          </div>
        ))}
      </Window>
    </div>
  )
}
