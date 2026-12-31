# 5.16–5.18 · Relatório diário e alertas offline

Avanço técnico. Funções puras sobre retrato D1. Cron de produção permanece vazio.

## O que este código prova

- Relatório datado em BRT, determinístico, com pedidos, receita e margem N/D.
- Alertas locais para agenda ligada, pausa, controle inválido, prazo vencido, falha, decisão pendente, reserva aberta, limite de perfil e catálogo N/D ou vazio.
- Leitura SQLite local das migrações 0001–0016.
- `src/official.ts` não exporta `scheduled` e `wrangler.official.toml` mantém `crons = []`.

## O que NÃO está provado

- Execução observada de rotina diária em produção.
- Envio de alerta, e-mail, Slack ou autonomia sem comando manual.
- Qualquer KPI comercial real.

## Dependências

Ligar agenda ou cron em produção continua bloqueado e exigiria autorização separada. Este PR não faz deploy.
