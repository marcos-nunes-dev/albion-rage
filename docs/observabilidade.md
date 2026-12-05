# Observabilidade: uso, gastos, gargalos e bugs

Tudo fica no próprio Supabase (projeto `tvtckvfvqyabcdwmlxma`). Dá para ler com SQL pelo painel ou
pelo Claude (MCP do Supabase, `execute_sql`). O comando `/saude` faz o diagnóstico completo.

## O que é gravado

### `ops_runs`: uma linha por trabalho ou evento

| service | kind | quando | `detail` |
|---|---|---|---|
| worker | `session_analysis` | cada análise de sessão | `recordings`, `battles`, `linked`, `rejected`, `bad_files`, `downloads`, `downloadedBytes`, `cacheHits`, `files`, `lightened`, `events`, `overBudget`, `rss_mb`, `error` |
| worker | `battle_rebuild` | cada relatório consolidado | `sessions`, `recordings`, `copied` (copiou a luta da sessão única), contadores de leitura, `rss_mb`, `error` |
| worker | `killboard` | cada checagem no killboard oficial | `verified`, `relevant`, `confirmed`, `checked`, `fame`, `final`; `ok=false` = API do jogo fora |
| worker | `purge` | arquivos de mais de 7 dias removidos | `files` |
| worker | `heartbeat` | a cada 5 min | `rss_mb`, `heap_mb`, `vcpu` (vCPUs usados em média), `loop_lag_p99_ms`, `loop_lag_max_ms`, `uptime_min` |
| worker | `snapshot` | a cada hora (tirou `ops_snapshots`) | `error` |
| worker | `queue_error` | uma fila falhou inteira | `ref` = fila, `error` |
| web | `error` | erro no servidor do site | `ref` = caminho, `message`, `digest`, `route`, `type` |
| web | `report_render` | relatório gerado sem cache | `ref` = battle, `bytes`; `duration_ms` |
| web | `heartbeat` | a cada 5 min | `rss_mb`, `heap_mb`, `vcpu`, `report_hits`, `report_renders`, `report_cache_mb` |
| app | `start` | o app abriu | `os`, `os_release`, `arch`, `game_data`; `version` = versão do app, `user_id` (se logado) |
| app | `crash` | exceção não tratada | `error`, `stack` |
| app | `upload_error` | envio recusado (fora o offline) | `error`, `code`, `mode` |
| app | `capture_error` | a captura não inicia (Npcap etc.) | `error` |

`version` traz o id do deploy do Railway (worker/site) ou a versão do app.

O app nunca envia gravações, chat ou nada do jogo por aqui: só o próprio estado. Erros repetidos vão
no máximo uma vez a cada 10 min por PC. O banco limita a 30 linhas por minuto por conta e 300 por
minuto para clientes sem login.

### `ops_snapshots`: a foto do sistema, de hora em hora

`data` traz:
- `db_bytes` e `tables_bytes` (por tabela);
- `storage` (arquivos e bytes das gravações);
- `uploads_24h` (arquivos, leves, bytes, bytes leves, contas, sessões);
- `app_versions_24h` (contas por versão);
- `sessions` (total, abertas em 24 h, enviando na última hora);
- `recorders_live` (apps com presença nos últimos 2 min; só os apps até a 0.8.x mandam presença, então desde a 0.9.0 tende a zero);
- `battles` (total, criadas em 24 h, listadas, maior número de jogadores e de abates em 24 h);
- `queues`:
  - `sessions_stale`: aguardando análise;
  - `sessions_failing`: 3+ tentativas;
  - `battles_pending`: battles da última semana com sessões e sem relatório;
  - `battles_failing`;
  - `killboard_pending`;
  - `purge_overdue`: arquivos com mais de 7 dias e 2 h ainda no armazenamento (as gravações ficam 7 dias desde 2026-12-04).

### Leituras prontas

- `select public.ops_health();`: o resumo para ler primeiro. Traz:
  - a última foto;
  - os trabalhos das últimas 24 h (quantidade, falhas, tempo médio e máximo, pico de memória);
  - os erros agrupados;
  - os últimos pulsos do worker e do site;
  - os apps abertos por versão.
- `select * from ops_daily order by day desc, service, kind;`: dia a dia (quantidade, falhas, média,
  p95, máximo, pico de memória).

## Consultas úteis

```sql
-- tendência de tamanho (banco e armazenamento) para prever quando o plano aperta
select at::date, max((data->>'db_bytes')::bigint)/1e6 as db_mb,
       max((data->'storage'->>'bytes')::bigint)/1e6 as storage_mb
from ops_snapshots group by 1 order by 1 desc limit 30;

-- os trabalhos mais lentos / que mais usaram memória na última semana
select at, kind, ref, duration_ms, detail->>'rss_mb' rss, detail->>'events' events, detail->>'error' error
from ops_runs where service = 'worker' and at > now() - interval '7 days'
order by duration_ms desc nulls last limit 20;

-- erros por tipo na última semana
select service, kind, left(coalesce(detail->>'error', detail->>'message'), 120) erro, count(*), max(at)
from ops_runs where not ok and at > now() - interval '7 days' group by 1, 2, 3 order by 4 desc;

-- uso real: contas com app aberto por dia e versões
select at::date, count(distinct user_id) contas, count(*) aberturas, jsonb_object_agg(coalesce(version,'?'), 1)
from ops_runs where service = 'app' and kind = 'start' group by 1 order by 1 desc;

-- CPU e memória médias do worker e do site por dia (base do custo do Railway)
select at::date, service, round(avg((detail->>'vcpu')::numeric), 3) vcpu_medio,
       round(avg((detail->>'rss_mb')::numeric)) rss_medio_mb, max((detail->>'rss_mb')::numeric) rss_pico_mb
from ops_runs where kind = 'heartbeat' group by 1, 2 order by 1 desc, 2;
```

## Gastos: como estimar

Preços consultados em 2026-12-02 (conferir nas páginas oficiais antes de decidir).

### Railway (cobra o uso real)

- US$ 10 por GB de RAM por mês, US$ 20 por vCPU por mês e US$ 0,05 por GB de saída.
- O plano Hobby custa US$ 5 e já inclui US$ 5 de uso, com até 6 réplicas por serviço.

```
custo/mês ≈ 10 × (rss_medio_mb / 1000) + 20 × vcpu_medio   (por serviço, pelos heartbeats)
          + 0,05 × GB servidos pelo site (≈ report_renders × bytes / 6, comprimido ~6×)
```

Atenção: no contêiner do Railway, o `rss_mb` que o Node relata sai menor que o `heap_mb`. Visto em
2026-12-02: RSS 33 MB com heap 55 MB. Por isso a memória medida aqui subestima a cobrada. Para
memória, use o maior entre `rss_mb` e `heap_mb` como piso e confira no painel **Usage** do Railway, que
é o valor cobrado. O `vcpu` é confiável.

### Supabase

| | Gratuito | Pro (US$ 25/mês) |
|---|---|---|
| Banco | 500 MB | 8 GB |
| Armazenamento | 1 GB | 100 GB |
| Saída | 5 GB/mês | 250 GB/mês |
| Arquivo | 50 MB | — |

Os números da foto `db_bytes` e `storage.bytes` contra esses limites dizem quanto falta.

## Sinais de alerta

| sinal | onde | o que fazer |
|---|---|---|
| `db_bytes` passando de ~70% do plano | `ops_snapshots` | upgrade do Supabase ou mover os relatórios para o armazenamento |
| `storage.bytes` crescendo mesmo com `purge` rodando, ou `purge_overdue` > 0 | foto / `ops_runs purge` | a limpeza dos 7 dias parou: ver `queue_error` da fila `manutenção` |
| `sessions_stale` alto por horas, ou `session_analysis` com `duration_ms` subindo | foto / `ops_daily` | worker não dá conta: mais réplicas no Railway |
| `rss_mb` do worker perto de 3000 | heartbeats / `max_rss_mb` | luta grande demais para o orçamento: baixar `FULL_EVENTS` ou dar mais memória (`NODE_OPTIONS`) |
| `loop_lag_p99_ms` alto | heartbeats | trabalho de CPU travando as filas |
| `sessions_failing` / `battles_failing` > 0 | foto e `errors_24h` | bug de análise: o `ref` diz qual sessão ou battle |
| `killboard` com `ok=false` em série | `ops_runs` | API do Albion fora: as checagens são refeitas sozinhas |
| `upload_error` com o mesmo `code` em muitas contas | `ops_runs app` | problema no servidor ou na versão do app |
| `app_versions_24h` com versões abaixo do mínimo | foto | quem não atualizou (a 0.6.2 é obrigatória) |
| `uploads_24h.light / files` perto de 0 em lutas grandes | foto | a regra de completo/leve não está agindo |

## Onde está o código

- `apps/worker/src/ops.ts` (`record`, `tracked`, `heartbeat`, `snapshot`);
- `apps/web/src/lib/ops.ts` e `apps/web/src/instrumentation.ts`;
- `apps/recorder/src/main/ops.ts`;
- banco: `supabase/migrations/*observability*.sql` e `*ops_snapshot*`.
