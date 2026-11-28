import { createClient } from '@supabase/supabase-js'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../lib/env'

export const dynamic = 'force-dynamic'

export default async function Baixar() {
  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } })
  const { data: v } = await db.from('app_versions').select('latest, notes, download_url, updated_at').eq('channel', 'stable').maybeSingle()

  return (
    <main>
      <section className="hero">
        <div>
          <p className="eyebrow">Windows · versão {v?.latest ?? '—'}</p>
          <h1>Baixar o Albion Rage</h1>
          <p className="lead">
            Instale, entre com o Discord e deixe aberto enquanto joga. O app grava sozinho, entra na sessão do caller e envia as lutas no
            fim de cada combate. Quando sair uma versão nova, ele avisa e se atualiza com um clique.
          </p>
          {v?.notes ? <p className="muted">Novidades: {v.notes}</p> : null}
          <div className="actions">
            {v?.download_url ? (
              <a className="btn btn-primary btn-l" href={v.download_url}>
                Baixar instalador
              </a>
            ) : (
              <span className="pill tone-warn">Instalador ainda não publicado</span>
            )}
            <a className="btn btn-ghost btn-l" href="https://npcap.com/#download" target="_blank" rel="noreferrer">
              Npcap (necessário)
            </a>
          </div>
        </div>
        <ol className="steps">
          <li>
            <b>Instale o Npcap</b> com as opções padrão (o leitor de rede que o Windows não traz).
          </li>
          <li>
            <b>Instale o Albion Rage</b>. Se o Windows avisar &quot;editor desconhecido&quot;, clique em &quot;Mais informações&quot; →
            &quot;Executar assim mesmo&quot;.
          </li>
          <li>
            <b>Desligue ExitLag/VPN</b> durante as lutas: eles escondem o tráfego do jogo.
          </li>
          <li>
            <b>Abra o app e entre no jogo.</b> Ele detecta seu personagem e sua guilda sozinho.
          </li>
        </ol>
      </section>
    </main>
  )
}
