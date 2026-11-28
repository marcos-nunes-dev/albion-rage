import { readFileSync, writeFileSync } from 'node:fs'
import { renderReport } from './src/html.ts'
const SP = process.argv[2]
const rep = JSON.parse(readFileSync(SP + '/rep.json', 'utf8'))[0].report
const PAY = '"><img src=x onerror=alert(1)>'
let colors = 0, names = 0
for (const b of rep.battles) for (const e of b.engagements) for (const p of e.phases) {
  for (const r of p.attack?.players ?? []) { r.color = PAY; colors++ ; r.name = '<img src=x onerror=alert(2)>'; names++ }
  for (const r of p.defense?.players ?? []) { r.color = PAY; colors++ }
  for (const x of p.defense?.enemies ?? []) { x.guild = '<img src=x onerror=alert(3)>' }
}
const html = renderReport(rep, [], { echartsSource: '' })
writeFileSync(SP + '/xss.html', html)
console.log({ colors, names, rawColorInjected: html.includes('style="--c:"><img src=x onerror=alert(1)>'), rawNameInHtml: html.includes('<img src=x onerror=alert(2)>'), nameInJson: html.includes('\u003cimg src=x onerror=alert(2)>') })
