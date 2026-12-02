---
description: Diagnóstico de saúde do Albion Rage em produção (uso, gastos, gargalos, erros) a partir das métricas do Supabase
---

Faça um diagnóstico da produção do Albion Rage em pt-BR, com base nas métricas gravadas no Supabase (projeto `tvtckvfvqyabcdwmlxma`; o que cada métrica significa está em `docs/observabilidade.md`, leia antes). Use o MCP do Supabase (`execute_sql`), só leitura.

1. `select public.ops_health();`: a última foto, os trabalhos e erros das últimas 24 h e os pulsos do worker e do site. Se o último pulso de um serviço tem mais de 15 min, ele está fora do ar: diga isso primeiro.
2. Tendência: as fotos dos últimos 30 dias (`ops_snapshots`), com tamanho do banco e do armazenamento, uploads por dia (completos e leves), sessões e battles. Projete quando cada limite do plano do Supabase seria atingido no ritmo atual.
3. Desempenho: `ops_daily` dos últimos 7 dias para o worker (tempo médio, p95 e máximo, pico de memória por tipo de trabalho). Aponte o que está piorando.
4. Gastos: estime o custo do Railway no mês pelos heartbeats (CPU e memória médias por serviço; fórmula no doc) e compare com os limites do Supabase.
5. Erros: agrupe as falhas da última semana por serviço, tipo e mensagem. Para cada um, diga o que significa e onde investigar no código. Use o `ref`: sessão, battle ou caminho do site.
6. Uso real: contas com app aberto por dia, versões em uso (alguém abaixo do mínimo?), maiores lutas (jogadores e abates).

Termine com uma lista curta e priorizada:
- o que está bem;
- o que precisa de atenção agora;
- o que vai precisar em breve, com a data estimada.

Não altere nada no banco nem no código sem pedir.

$ARGUMENTS
