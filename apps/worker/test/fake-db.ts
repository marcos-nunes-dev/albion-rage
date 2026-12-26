// A stand-in for supabase-js in unit tests: every query chain is recorded (table, operation, payload,
// filters) and answered by the test's handler when awaited; rpc and storage calls too.

import type { SupabaseClient } from '@supabase/supabase-js'

export interface Call {
  kind: 'from' | 'rpc' | 'storage'
  table: string
  op: string
  payload?: unknown
  filters: [string, ...unknown[]][]
}

type Answer = { data: unknown; error: { message: string } | null }

const OPS = new Set(['select', 'update', 'delete', 'insert', 'upsert'])

export function fakeDb(answer: (call: Call) => Partial<Answer> | undefined = () => undefined) {
  const calls: Call[] = []
  const respond = (call: Call): Answer => ({ data: null, error: null, ...answer(call) })
  const chain = (table: string) => {
    const call: Call = { kind: 'from', table, op: '', filters: [] }
    const builder: Record<string, unknown> = {}
    const handler: ProxyHandler<Record<string, unknown>> = {
      get(_, key: string) {
        if (key === 'then') {
          calls.push(call)
          const result = respond(call)
          return (resolve: (v: Answer) => void) => resolve(result)
        }
        return (...args: unknown[]) => {
          // a select after an update/delete returns rows: the operation stays the write
          if (OPS.has(key) && (!call.op || key !== 'select')) {
            call.op = key
            if (key !== 'select' && key !== 'delete') call.payload = args[0]
          } else call.filters.push([key, ...args])
          return proxy
        }
      },
    }
    const proxy = new Proxy(builder, handler)
    return proxy
  }
  const db = {
    from: (table: string) => chain(table),
    rpc: async (name: string, args: unknown) => {
      const call: Call = { kind: 'rpc', table: name, op: 'rpc', payload: args, filters: [] }
      calls.push(call)
      return respond(call)
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          const call: Call = { kind: 'storage', table: bucket, op: 'remove', payload: paths, filters: [] }
          calls.push(call)
          return respond(call)
        },
      }),
    },
  }
  return { db: db as unknown as SupabaseClient, calls }
}

/** A filter's arguments in a call (`in`, `eq`, …), the first one of that name. */
export const filter = (call: Call | undefined, name: string, column?: string) =>
  call?.filters.find(([n, c]) => n === name && (column == null || c === column))?.slice(2)
