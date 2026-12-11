import { describe, expect, it } from 'vitest'
import { inOneDrive } from '../src/main/settings'

describe('a recordings folder inside OneDrive', () => {
  it('is told by OneDrive folders from the environment or on the path', () => {
    const env = { OneDrive: 'C:\\Users\\Ana\\OneDrive', OneDriveCommercial: 'C:\\Users\\Ana\\OneDrive - Guilda SA' }
    expect(inOneDrive('C:\\Users\\Ana\\OneDrive\\Documentos\\Albion Rage', env)).toBe(true)
    expect(inOneDrive('c:/users/ana/onedrive - guilda sa/Albion Rage', env)).toBe(true)
    expect(inOneDrive('E:\\Backup\\OneDrive\\Albion Rage', {})).toBe(true)
    expect(inOneDrive('C:\\Users\\Ana\\AppData\\Local\\Albion Rage\\gravacoes', env)).toBe(false)
    expect(inOneDrive('C:\\Users\\Ana\\OneDriveNot\\x', env)).toBe(false)
    expect(inOneDrive('C:\\Users\\Ana\\Documents\\Albion Rage', env)).toBe(false)
  })
})
