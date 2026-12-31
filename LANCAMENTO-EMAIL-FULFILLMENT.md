# E-mail, fulfillment, autonomia nível 2, cancelamento e plano de produção

Decisões do titular em 31/12/2026. Alterações somente no QA. Produção não é alterada por este documento.

## 1 · E-mail (alertas, relatório diário e "Pagar pedido C7")

Destino único: `eduardostuhr22@gmail.com`.

- A zona `storeutilities.com.br` foi adicionada na Cloudflare (plano Free), ainda **pendente**. Os nameservers continuam na GoDaddy (`ns59.domaincontrol.com`, `ns60.domaincontrol.com`).
- Registros copiados para a zona Cloudflare, todos **DNS only** (proxy desligado):
  - `A` `storeutilities.com.br` → `23.227.38.65`
  - `CNAME` `www` → `shops.myshopify.com`
  - `CNAME` `_domainconnect` → `_domainconnect.gd.domaincontrol.com`
  - `TXT` `_dmarc` → `v=DMARC1; p=quarantine; adkim=r; aspf=r; rua=mailto:dmarc_rua@onsecureserver.net;`
- Não havia MX nem TXT no domínio principal. Não havia TXT de verificação da Shopify.
- Registros de Email Sending já gravados na zona Cloudflare, em subdomínio separado, sem afetar a loja:
  - `MX` `cf-bounce` → `route1.mx.cloudflare.net` (65), `route2.mx.cloudflare.net` (83), `route3.mx.cloudflare.net` (28)
  - `TXT` `cf-bounce` → `v=spf1 include:_spf.mx.cloudflare.net ~all`
  - `TXT` `cf-bounce._domainkey` → chave DKIM fornecida pela Cloudflare
- O DMARC existente é mantido. A Cloudflare não sobrescreve DMARC já publicado.
- O destino `eduardostuhr22@gmail.com` foi cadastrado e ficou **verificado** na hora, porque é o e-mail da própria conta Cloudflare. Não há clique de verificação pendente para o destino.
- Ativar o Email Sending exige zona **ativa**. A API respondeu `Active zone required` enquanto a zona está pendente.

### O que fazer na GoDaddy

Trocar os nameservers de `storeutilities.com.br`:

- De: `ns59.domaincontrol.com` e `ns60.domaincontrol.com`
- Para: `marlowe.ns.cloudflare.com` e `matteo.ns.cloudflare.com`

Não basta adicionar registros na GoDaddy: o Email Sending da Cloudflare só configura e valida o domínio quando o DNS está na Cloudflare.

Antes da troca, conferir na zona Cloudflare se os quatro registros da loja continuam iguais e com proxy desligado.

Depois que a zona ficar ativa:

1. Ativar Email Sending em `storeutilities.com.br`.
2. Adicionar no `dropai-qa` o binding `EMAIL` (`send_email`, destino permitido somente `eduardostuhr22@gmail.com`) e `QA_AGENT_EMAIL_FROM=avisos@storeutilities.com.br`.
3. Ligar `QA_AGENT_EMAIL_ENABLED=true`.
4. Enviar a caixa de saída uma vez. Cada linha é reservada antes do envio; repetição não duplica. Amostras ficam `amostra_sem_envio`, com assunto começando por `[AMOSTRA]`, e não são enviadas.

Enquanto isso, `QA_AGENT_EMAIL_ENABLED` continua `false`.

## 2 · Fulfillment e rastreio reais (item 4.2)

- Flag `SHOP_FULFILLMENT_WRITES_ENABLED`. Só `true` libera a escrita, e só no QA, com a credencial dedicada `SHOP_FULFILLMENT_CLIENT_ID` / `SHOP_FULFILLMENT_CLIENT_SECRET`.
- A escrita só ocorre quando o titular registra o rastreio de um pedido real, pelo painel (`c7PaymentPaid` com rastreio, ou `logisticsTracking`).
- `notifyCustomer=true`: a Shopify envia o e-mail de envio ao cliente.
- Idempotência: registro em `records` por pedido, releitura da Shopify antes de escrever e bloqueio se a resposta se perder.
- Pedido marcado como teste na Shopify, pedido cancelado e pedido não pago não recebem fulfillment real.
- Pedido de amostra do QA continua na Shopify simulada.
- Não existe pagamento automático. O titular paga o C7.

## 3 · Autonomia nível 2

Flag `QA_AGENT_AUTONOMY_LEVEL=2`, somente QA.

Livres no nível 2: relatórios, checagens, análises, rascunhos e distribuição interna de tarefas entre agentes.

Continuam com aprovação do titular:

- qualquer alteração na Shopify (MERCURY)
- resposta a cliente (IRIS)
- gasto de dinheiro ou qualquer pagamento
- publicação ou post de marketing
- contato com fornecedor

Tetos de IA mantidos: US$ 3,00 por mês, US$ 0,09 por dia, R$ 20 por mês.

## 4 · Cancelamento e reembolso (item 4.3)

Nada é cancelado pelo sistema.

1. O titular faz o pedido real de teste (luminária, Pix) e informa o número.
2. No QA, `POST /api/procedures` com `{"op":"cancellationRead","orderId":"gid://shopify/Order/..."}` lê o pedido com a credencial dedicada: cancelado, situação financeira, envio e se é teste.
3. No admin da Shopify: abrir o pedido → Cancelar pedido → reembolsar o valor → confirmar. Opcional: avisar o cliente.
4. No Mercado Pago, conferir que o Pix voltou ao pagador.
5. Registrar no painel: `{"op":"cancellationRecord","orderId":"...","cancelled":true,"refunded":true,"refundAmountCents":7740,"note":"teste"}`. É só log em `records`; não escreve na Shopify.
6. Ler de novo com `cancellationRead` e confirmar `cancelledAt` preenchido e situação `REFUNDED`.

## 5 · Plano de produção para o lançamento (item 8)

Não executar agora.

Estado atual da produção: deployment `0c600cee`, versão `a899f99c`, sem cron, agentes desligados. O painel mostra "Pedidos não integrados · receita e margem N/D" porque a leitura de pedidos não está ligada.

Preparado no código, desligado:

- `PROD_FULFILLMENT_READ_ENABLED=true` faz o painel de produção ler os pedidos recentes com o app dedicado e mostrar a quantidade. Sem a flag, continua N/D.
- A entrada oficial só repassa `SHOP_FULFILLMENT_CLIENT_ID` e `SHOP_FULFILLMENT_CLIENT_SECRET` quando essa flag de leitura é `true`.
- A flag de leitura não liga escrita. A escrita real continua restrita ao QA.

Passos futuros, cada um com aprovação do titular:

1. Backup do D1 de produção e registro dos bindings atuais, incluindo `ASSETS`.
2. Publicar a versão da `main` já revisada no QA, preservando todos os bindings e segredos. Conferir bindings antes e depois. Produção continua sem cron.
3. Gravar na produção os segredos do app dedicado, sem trocar os segredos existentes.
4. Ligar `PROD_FULFILLMENT_READ_ENABLED=true` e conferir no painel a leitura do pedido de teste.
5. E-mail em produção só depois do domínio ativo e de uma flag própria. Não faz parte deste deploy.
6. Agentes em produção só depois do lançamento, começando no nível 2 e com os mesmos tetos.
7. Escrita de fulfillment em produção só com flag própria e nova aprovação. Hoje o código recusa escrita fora do QA.
8. Rollback: voltar a versão anterior pelo deployment registrado antes da publicação e conferir bindings, `ASSETS` e ausência de cron.
