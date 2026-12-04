// The guild slug the app sends must be the one the server builds (public.slug, supabase/migrations).

import { describe, expect, it } from 'vitest'
import { slug } from '../src'

describe('slug', () => {
  it('drops accents, case and symbols like the server', () => {
    expect(slug('S L I C E D')).toBe('s-l-i-c-e-d')
    expect(slug('Ânimo & Fúria!')).toBe('animo-furia')
    expect(slug('  ')).toBe('')
  })
})
