// Passive global key listening for the caller's drop key (works while the game has focus and even
// when the caller is silenced, since nothing is sent to the game). Only key codes are observed, never
// typed text, and only the configured key is acted upon. Optional: without the native module the app
// still works, with the slot signal only.

import { createRequire } from 'node:module'

type Hook = {
  on(event: 'keydown', listener: (e: { keycode: number }) => void): void
  start(): void
  stop(): void
}

export interface KeyListener {
  available: boolean
  /** Next key pressed within `timeoutMs` (to choose the drop key). */
  next(timeoutMs: number): Promise<string | null>
  onKey(listener: (key: string) => void): void
  stop(): void
}

export function createKeyListener(): KeyListener {
  let hook: Hook | null = null
  let names = new Map<number, string>()
  try {
    const require = createRequire(import.meta.url)
    const mod = require('uiohook-napi') as { uIOhook: Hook; UiohookKey: Record<string, number> }
    hook = mod.uIOhook
    names = new Map(Object.entries(mod.UiohookKey).map(([name, code]) => [code, name]))
  } catch {
    hook = null
  }
  const listeners = new Set<(key: string) => void>()
  let waiting: ((key: string | null) => void) | null = null
  if (hook) {
    hook.on('keydown', (e) => {
      const key = names.get(e.keycode) ?? `K${e.keycode}`
      if (waiting) {
        waiting(key)
        waiting = null
        return
      }
      for (const l of listeners) l(key)
    })
    try {
      hook.start()
    } catch {
      hook = null
    }
  }
  return {
    available: hook != null,
    next: (timeoutMs) =>
      new Promise((resolve) => {
        if (!hook) return resolve(null)
        // a click on another "Definir tecla" before a key: the earlier one ends with none
        waiting?.(null)
        const mine = (key: string | null) => {
          clearTimeout(timer)
          if (waiting === mine) waiting = null
          resolve(key)
        }
        const timer = setTimeout(() => mine(null), timeoutMs)
        waiting = mine
      }),
    onKey: (listener) => listeners.add(listener),
    stop: () => hook?.stop(),
  }
}
