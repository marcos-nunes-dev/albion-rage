import { CC_WORDS } from '@ang/analysis'
import { HELD_WORDS, localizeText } from '@ang/i18n'
import { describe, expect, it } from 'vitest'

// 2026-12-25 review: the CC words grew to every kind (analysis control.ts CC_WORDS) while the translation knew six:
// "estava puxado por Tornado de Terra de X no drop" stayed Portuguese in English. One list for both.
describe('every CC word of a verdict has its English', () => {
  it('each word, in each verdict that says it', () => {
    for (const word of [...Object.values(CC_WORDS), 'sob CC']) {
      expect(HELD_WORDS[word], word).toBeDefined()
      const en = localizeText('en', `estava ${word} por Tornado de Terra de Player1 no drop`)
      expect(en, word).toBe(`was ${HELD_WORDS[word]} by Player1's Earth Tornado in the drop`)
      expect(localizeText('en', `${word} por Tornado de Terra de Player1 de -1.0s a +2.0s do engage`), word).toBe(
        `${HELD_WORDS[word]} by Player1's Earth Tornado from -1.0s to +2.0s of the engage`,
      )
    }
  })
})
