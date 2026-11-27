// Tiny streaming-ish XML tag scanner. Good enough for the ao-bin-dumps files
// (attributes always double-quoted, no CDATA we care about).

const TAG = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[^\s=>/]+\s*=\s*"[^"]*")*)\s*(\/?)>/g
const ATTR = /([^\s=]+)\s*=\s*"([^"]*)"/g

export type XmlTag = { type: 'open'; name: string; attrs: Record<string, string> } | { type: 'close'; name: string }

export function* scanTags(xml: string): Generator<XmlTag> {
  TAG.lastIndex = 0
  for (let match = TAG.exec(xml); match; match = TAG.exec(xml)) {
    const [, closing, name, rawAttrs = '', selfClosing] = match
    if (!name) continue
    if (closing) {
      yield { type: 'close', name }
      continue
    }
    const attrs: Record<string, string> = {}
    ATTR.lastIndex = 0
    for (let a = ATTR.exec(rawAttrs); a; a = ATTR.exec(rawAttrs)) attrs[a[1] as string] = a[2] as string
    yield { type: 'open', name, attrs }
    if (selfClosing) yield { type: 'close', name }
  }
}
