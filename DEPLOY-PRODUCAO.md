# Deploy de produção · DROP-AI (`dropai`)

Este PR **não** publica o Worker, **não** altera o D1 remoto e **não** liga flags. A publicação continua pela API da Cloudflare, depois da revisão.

Titular: Eduardo. Autorização de preparação: 02/01/2027. Loja: Store Utilities. Fornecedor: C7 Drop.

## Flags novas (todas desligadas no modelo)

| Flag | Efeito quando `true` |
| --- | --- |
| `PROD_FULFILLMENT_READ_ENABLED` | Painel e relatório leem pedidos reais. Já existia. |
| `PROD_AGENT_EMAIL_ENABLED` | Envia a caixa de saída só para `eduardostuhr22@gmail.com`. |
| `PROD_AGENT_EMAIL_FROM` | Deve ser `avisos@storeutilities.com.br`. |
| `PROD_AGENT_ROUTINES_ENABLED` + `PROD_AGENT_AUTONOMY_LEVEL=2` | Ciclo diário no nível 2. |
| `PROD_AGENT_AI_ENABLED` | Resumo por IA, com tetos US$ 3,00/mês, US$ 0,09/dia, R$ 20/mês. |
| `PROD_C7_CHECK_ENABLED` | Conferência de estoque/preço C7. |
| `PROD_C7_PAYMENT_POLL_ENABLED` | Polling de pedidos pagos e e-mail "Pagar pedido C7" uma vez por pedido. |
| `PROD_FULFILLMENT_WRITES_ENABLED` | Escrita de rastreio na Shopify, só quando o titular registra o rastreio. |

`SHOP_FULFILLMENT_WRITES_ENABLED` continua só no QA. Em produção a entrada oficial força essa flag e as de Gubo/CJ para `false`.

## Segredos e bindings

Já existentes: `DB`, `ASSETS`, `ADMIN_HASH`, Access de produção, pin do D1.

Novos ou agora usados em produção, só depois da flag correspondente:

- `SHOP_DOMAIN=ap0ph9-tw.myshopify.com`
- `SHOP_FULFILLMENT_CLIENT_ID` / `SHOP_FULFILLMENT_CLIENT_SECRET` (app dedicado; leitura, polling ou escrita)
- Binding `EMAIL` (`send_email`, destino só `eduardostuhr22@gmail.com`)
- `OPENAI_API_KEY` só se `PROD_AGENT_AI_ENABLED=true`

A entrada `src/official.ts` só repassa cada segredo quando a flag dona está ligada. Não repassa chave Gubo de fluxo, CJ, nem credencial de pagamento.

## Cron (o modelo versionado permanece `crons = []`)

Incluir na publicação, **depois** do Worker novo, ainda com flags desligadas:

- `*/15 * * * *` — polling de pedidos pagos
- `0 */6 * * *` — conferência C7
- `0 10 * * *` — ciclo diário (07:00 BRT)

Sem a flag, o handler oficial só encaminha o evento e cada rotina sai sem efeito.

## Migração

Nenhuma migração D1. O esquema dos agentes (`agent_*`) é `CREATE TABLE IF NOT EXISTS` na primeira execução autorizada. Pedidos C7 usam `records`.

## Ordem segura para ligar

1. Backup do D1 `dropai` e lista dos bindings atuais, inclusive `ASSETS`.
2. Publicar o Worker com este código, flags novas em `false`, cron ainda vazio. Conferir bindings.
3. Gravar os segredos do app dedicado. Não trocar segredos antigos.
4. Ligar `PROD_FULFILLMENT_READ_ENABLED=true`. Conferir no painel: 0 pedidos aparece como zero, não N/D. Pedido `#1001` não entra.
5. Com o domínio de e-mail ativo, gravar `EMAIL` e `PROD_AGENT_EMAIL_FROM=avisos@storeutilities.com.br`, depois `PROD_AGENT_EMAIL_ENABLED=true`. Enviar a caixa uma vez.
6. Ligar `PROD_C7_CHECK_ENABLED=true` e o cron `0 */6 * * *`.
7. Ligar `PROD_C7_PAYMENT_POLL_ENABLED=true` e o cron `*/15 * * * *`. Um pedido pago real gera um único e-mail. O titular paga o C7 e registra no painel Operações.
8. Ligar `PROD_AGENT_ROUTINES_ENABLED=true` e `PROD_AGENT_AUTONOMY_LEVEL=2`, cron `0 10 * * *`. IA só com `PROD_AGENT_AI_ENABLED=true`.
9. Escrita de rastreio por último: `PROD_FULFILLMENT_WRITES_ENABLED=true`. A pausa (`paused: true`) continua bloqueando essa escrita.

## Pausa

`paused: true` bloqueia a escrita real de rastreio (painel e `c7PaymentPaid` com código).

Despausar em produção reabre a pesquisa oficial já existente (Tavily, leitura da loja, catálogo/frete Gubo) **somente se essas flags antigas estiverem `true`**. Neste modelo elas permanecem `false`. Despausar **não** liga Gubo Flow, CJ, compra no C7 nem pagamento pelo sistema. `C7_PAYMENT_BY_SYSTEM` continua `false`. TITAN não compra e não paga.

Deixe `paused: true` até o passo 9. Para gravar rastreio, retome o sistema e mantenha Gubo/CJ desligados.

## Verificar

- Painel → Operações: flags, pedidos, fila C7.
- `POST /api/procedures` `{"op":"c7PaymentList"}` só com a flag de polling.
- Pedido de teste, `#1001`, cancelado, reembolsado ou já enviado não gera e-mail.
- Relatório diário com zero pedidos diz `Pedidos reais: 0`.
- Aprovações: o número do resumo é o da lista. Não há `comprar_fornecedor`.

## Rollback

1. Voltar o deployment anterior registrado antes da publicação.
2. Recolocar flags novas em `false` e `crons = []`.
3. Conferir bindings, `ASSETS` e Access.
4. D1: as tabelas `agent_*` podem ficar; não apague `records` de pagamento sem conferir o pedido.
