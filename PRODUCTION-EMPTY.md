# 8.10 · Produção sem dados fictícios

Avanço técnico offline. Não inspeciona o artefato já publicado e não autoriza deploy.

## O que este código prova

- O painel oficial só navega para Visão geral, Central de agentes, Calculadora, Auditoria e Configurações. Qualquer outro índice volta à visão geral.
- `GET /api/state` no ambiente oficial inclui `commercial` com pedidos, receita, margem e lucro em `null` e motivo explícito de N/D.
- Migrações 0001–0016 começam sem catálogo, pedido, demo ou estudo comercial.
- Bundles de `src/main.tsx` e `src/official.ts` não incluem laboratório, simulador, marketing, estúdio nem marcadores fictícios conhecidos.
- A lista de rotas oficiais permanece `GET /api/state|/api/engine` e `POST /api/login|/api/logout|/api/control|/api/engine`.

## O que não está provado

- Inspeção do Worker e dos assets efetivamente instalados em produção.
- Ausência de linhas históricas já gravadas no D1 oficial.
- Qualquer fato comercial: pedido, receita, margem, SKU ou estoque.

A calculadora continua manual e vazia. Exemplos sintéticos permanecem fora do bundle operacional.
