import { describe, expect, it } from 'vitest'
import { isTransient } from '../src/errors'

describe('failures that go away by trying again', () => {
  it('network, server busy, and a report file the storage did not take', () => {
    expect(isTransient('fetch failed')).toBe(true)
    expect(isTransient('503 Service Unavailable')).toBe(true)
    expect(isTransient('falha ao gravar o relatório no armazenamento: <none>')).toBe(true)
  })
  it('a broken session or a missing report file fail the same way again', () => {
    expect(isTransient('nenhuma gravação legível')).toBe(false)
    expect(isTransient('relatório no armazenamento: vazio')).toBe(false)
  })
})
