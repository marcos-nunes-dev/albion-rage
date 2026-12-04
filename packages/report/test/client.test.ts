import { parse } from 'acorn'
import { describe, expect, it } from 'vitest'
import { CLIENT_JS } from '../src/client'

type Node = { type: string; [k: string]: unknown }

/** Every identifier the node uses, outside the functions it declares (those run later, not right away). */
function usedNow(node: unknown, out: Set<string>): Set<string> {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const n of node) usedNow(n, out)
    return out
  }
  const n = node as Node
  if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') return out
  if (n.type === 'Identifier') out.add(n.name as string)
  for (const [k, v] of Object.entries(n)) {
    // a property name (x.root, { root: … }) is not the variable
    if ((n.type === 'MemberExpression' && k === 'property' && !n.computed) || (n.type === 'Property' && k === 'key' && !n.computed))
      continue
    usedNow(v, out)
  }
  return out
}

describe('the report page script', () => {
  // a string inside a template: a syntax error would only show in the browser
  it('is valid JavaScript', () => {
    expect(() => new Function(CLIENT_JS)).not.toThrow()
  })

  // nothing type-checks the script: a const used before its line throws as the page opens (the report
  // embedded on the session page used `root` 30 lines before declaring it, 2026-12-04)
  it('uses no top-level const or let before its declaration', () => {
    const program = parse(CLIENT_JS, { ecmaVersion: 'latest' }) as unknown as { body: Node[] }
    const iife = (program.body[0] as { expression: { callee: { body: { body: Node[] } } } }).expression.callee.body.body
    const later = new Map<string, number>()
    iife.forEach((st, i) => {
      if (st.type !== 'VariableDeclaration' || st.kind === 'var') return
      for (const d of st.declarations as { id: Node }[]) if (d.id.type === 'Identifier') later.set(d.id.name as string, i)
    })
    const early: string[] = []
    iife.forEach((st, i) => {
      for (const name of usedNow(st, new Set())) {
        const at = later.get(name)
        if (at != null && at > i) early.push(`${name} (statement ${i}, declared at ${at})`)
      }
    })
    expect(early).toEqual([])
  })
})
