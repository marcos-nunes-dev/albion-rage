import { type Lang, LOCALE } from '@ang/i18n'
import { LEGAL_UPDATED, type LegalDoc } from '../lib/legal'

/** The privacy policy or the terms of use (lib/legal.ts), in the reader's language. */
export function LegalPage({ doc, lang, updated }: { doc: LegalDoc; lang: Lang; updated: string }) {
  return (
    <main className="wrap legal">
      <header>
        <h1>{doc.title}</h1>
        <p className="lead">{doc.lead}</p>
        <p className="mono muted small">
          {updated} {new Date(`${LEGAL_UPDATED}T12:00:00Z`).toLocaleDateString(LOCALE[lang], { dateStyle: 'long', timeZone: 'UTC' })}
        </p>
      </header>
      {doc.sections.map((s) => (
        <section key={s.title}>
          <h2>{s.title}</h2>
          {s.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      ))}
    </main>
  )
}
