# Segurança

Encontrou uma falha de segurança (acesso a sessões ou relatórios protegidos, gravações de outras pessoas, contas, o app desktop…)? **Não abra uma issue pública.** Fale em privado com o mantenedor:

- Discord: **marcosnunes_**

Conte o que encontrou, como reproduzir e o impacto. A resposta vem assim que possível; a correção é publicada antes de qualquer divulgação.

## O que está no escopo

- O site e a API (Supabase: políticas de acesso, funções `rpc`, armazenamento das gravações)
- O analisador (`apps/worker`)
- O app desktop (`apps/recorder`): atualizações, links `albion-rage://`, captura

## Como o projeto se protege

- Nenhuma chave fica no código: tudo vem de variáveis de ambiente (`.env*` nunca entra no repositório).
- A chave `service_role` só existe no servidor do analisador; o app e o site usam a chave pública (`anon`), limitada pelas políticas de acesso (RLS) do banco.
- Senhas de sessão são guardadas só como hash, e as tentativas erradas bloqueiam por alguns minutos.
- O app só lê o tráfego de rede do jogo (captura passiva): não injeta nada, não lê memória, não envia pacotes ao jogo.
