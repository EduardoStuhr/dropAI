# 8.7 e 8.8 · Segurança e recuperação offline

Avanço técnico com testes. Não rotaciona segredo, não publica e não altera bindings.

## O que este código prova

- Allowlist oficial, cookie `SameSite=Strict`, checagem de origem e Access owner-only permanecem.
- Entrada oficial não exporta cron. Worker ignora agenda em `qa` e `production`.
- Template oficial mantém cron vazio e gates comerciais desligados.
- Árvore versionada não contém chave privada nem token de provedor.
- Restauração local passa a cobrir as 37 tabelas, inclusive `sessions`, `quota`, `events` e `locks`.
- Rollback de controle em SQLite local preserva pausa.

## O que NÃO está provado

- Rotação real de credenciais, restore do D1 remoto ou rollback do Worker publicado.
- Homologação comercial ou mudança de permissão.

Este PR não faz deploy e não aplica migração remota.
