# Fase 4 · Logística C7 (QA/simulação)

Logística habilitada somente no QA. Não compra no C7, não envia mensagem ao fornecedor e não reembolsa. Atualmente, o QA executa o fluxo de rastreio contra uma Shopify simulada, pois o Worker não tem credencial dedicada de fulfillment.

## O que este código cobre

- **4.1 / 4.5 · Transportadora.** `chooseCarrier` usa só cotações observadas no checkout C7 (PAC, SEDEX, Loggi, Jadlog) e escolhe sempre a mais barata, conforme a decisão do titular. O TITAN também pode passar as cotações atuais do pedido em `currentQuotes`. Se a mais barata exceder o prazo prometido, o código ainda a escolhe e sinaliza `PRAZO_ACIMA_DO_PROMETIDO`. Sem cotação para o destino, devolve `COTAR_NO_C7`. Salvador 40020-000 devolve `SEM_TRANSPORTADORA`. Compara com o frete cobrado na loja (R$ 27,50 Sul/Sudeste/Centro-Oeste, R$ 35,00 Norte/Nordeste).
- **Custo do pedido.** `orderSupplierCost` soma produto, NF de 4% sempre, embalagem R$ 1,50 por pedido e frete cotado.
- **4.7 · Processamento.** O pedido C7 é manual e do TITAN. A confirmação de processamento depende do código de rastreio registrado.
- **4.8 · Rastreio.** `fulfillmentDraft` continua gerando somente um rascunho local. `syncTracking`, em `src/operations/shopify-fulfillment.ts`, executa o fluxo autorizado descrito abaixo. Código diferente para o mesmo pedido é conflito.
- **4.9 · Notificações.** O fulfillment é criado com `notifyCustomer=true`, para a Shopify enviar seu e-mail de envio ao cliente. Habilitado apenas no QA. Em produção, `syncTracking` recusa antes de qualquer chamada.
- **4.10 / 4.12 · Monitoramento.** `monitorShipment` conta dias úteis (sem descontar feriados, então o alerta pode sair antes) e gera alertas locais: envio acima de 2 dias úteis, entrega acima do prazo da região (10 ou 21 dias úteis após envio), perto do prazo, sem movimentação há 5 dias úteis, entrega não realizada, aguardando retirada, devolvido ao remetente e extravio.
- **4.11 · Recebimento.** `receiptStatus` separa "entregue pela transportadora" de "confirmado pelo cliente".
- **4.12 · Entrega malsucedida e falta de estoque.** `failedDeliveryPlan` e `stockOutPlan` dizem o próximo passo e o responsável, sem mensagem automática.
- **4.13 · Cancelamento.** `cancellationPlan` separa antes da compra C7, comprado e não postado, postado e entregue.
- **4.14 / 4.15 · Trocas, devoluções e reembolso.** `returnPlan` cruza arrependimento de 7 dias (CDC art. 49, frete devolvido, reversa paga pela loja) com a garantia de 30 dias e as regras C7 (sem defeito vira crédito em mercadoria; defeito é trocado; produto errado pode ser corrigido, reembolsado ou virar saldo). `refundQuote` só calcula.
- **Painel.** Operações no QA mostra "Logística C7 · QA" com transportadoras, custos e regras. Pedidos reais aparecem como N/D.

## Decisões do titular em 31/12/2026

1. **Transportadora.** Sempre a opção mais barata entre as cotações disponíveis no C7, geralmente Loggi ou Jadlog.
2. **CEP sem transportadora.** `noCarrierPlan` determina que o TITAN primeiro tente cotar outra transportadora ou outro serviço no C7. Se a segunda cotação não foi feita ou falhou, o pedido não é cancelado. Se houver alternativas, usa a mais barata. Só quando a segunda cotação termina sem nenhuma opção, prepara cancelamento e reembolso integral (produto + frete). O cancelamento e o reembolso seguem pelo caminho humano autorizado; não há chamada a gateway.
3. **Rastreio e e-mail.** Quando o C7 envia o código de rastreio, criar o fulfillment na Shopify (`fulfillmentCreate`) e solicitar o e-mail de envio da Shopify com `notifyCustomer=true`. Esse comportamento é fixo na configuração e só funciona com `AGENT_ENV=qa` e `QA_ACCESS_AUTH_ENABLED=true`. Produção permanece desligada.

### Como o rastreio funciona

- O painel de Operações do QA mostra a simulação desse fluxo e tem o botão "Simular recebimento de rastreio" (`POST /api/procedures`, `op=logisticsSimulateFulfillment`). A simulação não acessa a Shopify.
- O C7 não tem API. O TITAN registra o código por `POST /api/procedures` com `op=logisticsTracking`, `actor=TITAN`, `orderId` (gid do pedido Shopify), `trackingCode` e `carrier`. Só o titular autenticado no QA pode chamar. O registro real também é recusado se o sistema estiver pausado.
- Antes de escrever, o fluxo confere as permissões do aplicativo, o estado do pedido, os fulfillments existentes e as fulfillment orders. Pedido cancelado, não pago, suspenso ou dividido entre vários locais não é enviado.
- O registro persistente usa a tabela `records` existente, sem migração. Repetir o mesmo código não cria outro fulfillment nem outro e-mail. Se a resposta da Shopify se perder, a próxima chamada relê a Shopify; se ainda não encontrar o fulfillment, não repete a escrita e pede conferência manual.

### Permissões

- Em 31/12/2026, o conector "Shopify Grok Connector App" tinha `read_orders`, `read_merchant_managed_fulfillment_orders`, `write_merchant_managed_fulfillment_orders` e `write_fulfillments`.
- O aplicativo do Worker DROP-AI é separado e foi configurado para leitura (`read_products`, `read_inventory`, `read_locations`). Para o Worker gravar rastreio na loja real, é necessário um aplicativo dedicado com `read_orders`, `read_merchant_managed_fulfillment_orders` e `write_merchant_managed_fulfillment_orders` (pedidos gerenciados pela própria loja). Pedidos atribuídos a outro app ou a terceiro exigiriam `write_assigned_fulfillment_orders` ou `write_third_party_fulfillment_orders`.
- As credenciais entram como segredos do Worker QA em `SHOP_FULFILLMENT_CLIENT_ID` e `SHOP_FULFILLMENT_CLIENT_SECRET`. O aplicativo dedicado "DropAI Fulfillment" usa esses dois nomes e o fluxo client credentials. Não é preciso alterar o aplicativo de leitura do catálogo.
- A escrita real continua desligada no código (`REAL_FULFILLMENT_WRITES_ENABLED=false`) até o teste de ponta a ponta, deixado pelo titular para o final. Mesmo com as credenciais, `receiveC7Tracking` recusa a escrita e o fluxo de pagamento registrado no QA continua simulando o fulfillment.
- O titular autenticado no QA pode ler os pedidos recentes e seus fulfillments, sem dados do cliente, por `POST /api/procedures` com `op=logisticsReadShopify`. Com `orderId` (gid do pedido), lê um pedido específico. Essa operação só faz consultas.


## 4.6 · Pagamento ao C7 feito pelo titular (31/12/2026 15:07)

O TITAN **nunca** paga o C7. O Eduardo paga cada pedido C7. Esta decisão substitui a atribuição anterior da compra e do pagamento ao TITAN.

- `src/operations/c7-payment-request.ts` monta o e-mail "Pagar pedido C7" somente para `eduardostuhr22@gmail.com`: número do pedido Shopify, nome do cliente e endereço completo, produtos com SKU e quantidade, link de cada produto no C7, transportadora mais barata e frete cotado, custo total (produtos + NF 4% + embalagem R$ 1,50 por pedido + frete), prazo de postagem de 2 dias úteis após o pagamento do cliente (descontando fins de semana e feriados nacionais fixos e Sexta-feira Santa) e lembrete para solicitar a NF.
- O e-mail entra na mesma tabela `agent_outbox` da fase 5, com `kind=pagar_pedido_c7`, e usa `deliverOutbox`. Sem configuração de e-mail, fica `bloqueado_configuracao` e sai na próxima entrega da caixa de saída depois que o envio for configurado. Um pedido gera um único e-mail.
- A chamada é `POST /api/procedures` com `op=c7PaymentEmail` e `request`, exclusiva do titular no QA. Ainda não há webhook que receba pedidos reais da Shopify automaticamente.
- Sem transportadora ou sem cotação, nenhum e-mail de pagamento é criado; vale a regra de cotar alternativa antes.
- Depois de pagar, o titular registra o pagamento no painel (`op=c7PaymentPaid`, `by=TITULAR`), ou o TITAN registra com `by=TITAN` quando o titular informar o pedido C7 ou o rastreio. Ao informar o rastreio, o fluxo chama o fulfillment Shopify existente, com as mesmas travas: Shopify simulada no QA enquanto a escrita real estiver desligada.
- Se o pagamento for registrado antes do envio do e-mail, o e-mail pendente é cancelado.
- O endereço do cliente fica somente no corpo do e-mail em `agent_outbox`. O registro do pedido em `records` não copia nome nem endereço.
- O painel permite ver um exemplo e guardar uma amostra. A amostra entra como `amostra_sem_envio` e nunca é enviada.
- Pagamento pelo sistema permanece desligado de forma permanente: `C7_PAYMENT_BY_SYSTEM=false`, `gates.payment=false`, e não existe código que pague ou faça checkout no C7. Produção recusa todas as operações deste fluxo.

## O que não está provado

Webhook Shopify, pedido real, compra real no C7, escrita de fulfillment, rastreio real, entrega física e reembolso real.

## Dependências do titular

O titular paga cada pedido C7 (4.6). Continuam pendentes: liberar a escrita real do Worker no teste de ponta a ponta, liberação futura em produção e o teste completo até a entrega física (4.16).
