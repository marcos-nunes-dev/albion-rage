// The brand's fonts for the link previews (Saira for titles, Inter for the rest), as TTF: the image
// renderer (Satori) reads no woff2, and Google Fonts serves TTF to a client that sends no browser name.
// Read once per server; without them (network down) the previews use the renderer's own font.

type Font = { name: string; data: ArrayBuffer; weight: 500 | 700; style: 'normal' }

const CSS_URL = 'https://fonts.googleapis.com/css2?family=Saira:wght@700&family=Inter:wght@500;700'

let fonts: Promise<Font[]> | null = null

async function load(): Promise<Font[]> {
  const css = await (await fetch(CSS_URL, { signal: AbortSignal.timeout(4_000) })).text()
  const faces = [...css.matchAll(/font-family: '([^']+)';[^}]*?font-weight: (\d+);[^}]*?src: url\(([^)]+)\) format\('truetype'\)/g)]
  return Promise.all(
    faces.map(async ([, name, weight, url]) => ({
      name: name as string,
      weight: Number(weight) as 500 | 700,
      style: 'normal' as const,
      data: await (await fetch(url as string, { signal: AbortSignal.timeout(4_000) })).arrayBuffer(),
    })),
  )
}

export function ogFonts(): Promise<Font[]> {
  fonts ??= load().catch(() => {
    // tried again on the next preview
    fonts = null
    return []
  })
  return fonts
}
