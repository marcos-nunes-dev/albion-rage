import { describe, expect, it } from 'vitest'
import { CLIENT_JS } from '../src/client'

describe('the report page script', () => {
  // a string inside a template: a syntax error would only show in the browser
  it('is valid JavaScript', () => {
    expect(() => new Function(CLIENT_JS)).not.toThrow()
  })
})
