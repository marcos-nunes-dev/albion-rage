# Contribuindo

Contribuições são bem-vindas: correções, melhorias na análise, novas comps, tradução, documentação.

## Como funciona

1. Faça um fork e crie uma branch a partir da `main`.
2. Abra um pull request explicando **o que** muda e **por quê** (com um exemplo de luta, quando for da análise).
3. O mantenedor revisa. **Só ele faz merge e deploy** (site, analisador, app e releases); nenhum PR é publicado sem revisão.

## Antes de abrir o PR

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
```

Os três precisam passar. Para rodar localmente, veja o `README.md` (Supabase local, site e analisador).

## Regras

- **Nunca** coloque chaves, senhas, tokens ou arquivos `.env` no código ou nos commits.
- **Nunca** coloque gravações reais (`.ndjson`, `.pcap`) com nomes de jogadores: use dados anonimizados (`Player1`, `Guild1`).
- O app precisa continuar sendo **captura passiva**: só ler o tráfego de rede do jogo, sem injetar, sem ler memória, sem automatizar nada. PRs que mudem isso não serão aceitos.
- Mantenha o estilo do código ao redor (Biome formata e aponta problemas: `pnpm format`).

Falhas de segurança: veja `SECURITY.md` (não abra issue pública).
