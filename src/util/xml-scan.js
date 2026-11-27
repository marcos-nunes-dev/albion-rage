// Tiny streaming-ish XML tag scanner. Good enough for the ao-bin-dumps files
// (attributes always double-quoted, no CDATA we care about).

const TAG = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[^\s=>/]+\s*=\s*"[^"]*")*)\s*(\/?)>/g
const ATTR = /([^\s=]+)\s*=\s*"([^"]*)"/g

export function* scanTags(xml) {
  TAG.lastIndex = 0
  let match
  while ((match = TAG.exec(xml))) {
    if (!match[2]) continue
    const [, closing, name, rawAttrs, selfClosing] = match
    if (closing) {
      yield { type: 'close', name }
      continue
    }
    const attrs = {}
    ATTR.lastIndex = 0
    let a
    while ((a = ATTR.exec(rawAttrs))) attrs[a[1]] = a[2]
    yield { type: 'open', name, attrs }
    if (selfClosing) yield { type: 'close', name }
  }
}
