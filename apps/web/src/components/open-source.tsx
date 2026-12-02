// The project is open source: anyone can read the code and check what the app does.

import { type Lang, translator } from '@ang/i18n'

export const REPO_URL = 'https://github.com/marcos-nunes-dev/albion-rage'

export function GitHubIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

const CHECKS: [string, string][] = [
  [
    'Captura passiva',
    'O app só lê o tráfego de rede do jogo. Não injeta nada, não lê a memória do jogo, não envia pacotes e não automatiza nada.',
  ],
  ['Sem senha do jogo', 'O app nunca pede nem toca na sua conta do Albion. O login é pelo Discord, só para abrir e entrar nas sessões.'],
  [
    'Dados protegidos',
    'As regras de acesso estão no banco e no código: sessões com senha ficam fora do site público, e cada um só envia gravações para as próprias sessões.',
  ],
]

/** The home's open source section: what anyone can check, and a terminal-like window to clone it. */
export function OpenSource({ lang }: { lang: Lang }) {
  const t = translator(lang)
  return (
    <section className="wrap oss reveal" id="codigo-aberto">
      <div className="oss-copy">
        <span className="fig-label">{t('Código aberto')}</span>
        <h2>
          {t('Não precisa confiar.')}
          <br />
          <span>{t('Confira você mesmo.')}</span>
        </h2>
        <p className="lead">
          {t(
            'Todo o código do app, do site e da análise é público. Qualquer pessoa pode ler, compilar e ver exatamente o que o Albion Rage faz no seu PC.',
          )}
        </p>
        <ul className="oss-checks">
          {CHECKS.map(([title, d]) => (
            <li key={title}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                <path d="m5 12 5 5L20 7" />
              </svg>
              <div>
                <b>{t(title)}</b>
                <span>{t(d)}</span>
              </div>
            </li>
          ))}
        </ul>
        <div className="actions">
          <a className="btn btn-light" href={REPO_URL} target="_blank" rel="noreferrer">
            <GitHubIcon /> {t('Ver o código no GitHub')}
          </a>
          <a className="btn btn-dark" href={`${REPO_URL}/blob/main/SECURITY.md`} target="_blank" rel="noreferrer">
            {t('Achou uma falha?')}
          </a>
        </div>
      </div>
      <div className="window oss-term" aria-hidden="true">
        <div className="oss-term-bar">
          <i />
          <i />
          <i />
          <span>terminal</span>
        </div>
        <pre>
          <span className="dim">$</span> git clone {REPO_URL.replace('https://', '')}
          {'\n'}
          <span className="dim">Cloning into &apos;albion-rage&apos;… done.</span>
          {'\n\n'}
          <span className="dim">$</span> ls albion-rage
          {'\n'}
          <span className="t-dir">apps/</span>
          {'      '}
          <span className="dim">recorder · web · worker</span>
          {'\n'}
          <span className="t-dir">packages/</span>
          {'  '}
          <span className="dim">albion · analysis · report</span>
          {'\n'}
          <span className="t-dir">supabase/</span>
          {'  '}
          <span className="dim">{t('regras de acesso do banco')}</span>
          {'\n'}
          LICENSE{'    '}
          <span className="dim">GPL-3.0</span>
          {'\n'}
          SECURITY.md
          {'\n\n'}
          <span className="dim">$</span> pnpm test
          {'\n'}
          <span className="t-ok">✓</span> {t('todos os testes passaram')}
          <span className="oss-caret" />
        </pre>
      </div>
    </section>
  )
}
