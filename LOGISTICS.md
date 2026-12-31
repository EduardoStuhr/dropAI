# Fase 4 · Logística C7 (QA/simulação)

Avanço técnico offline. Não lê pedido real, não compra no C7, não grava fulfillment na Shopify, não envia mensagem a cliente ou fornecedor e não reembolsa.

## O que este código cobre

- **4.1 / 4.5 · Transportadora.** `chooseCarrier` usa só cotações observadas no checkout C7 (PAC, SEDEX, Loggi, Jadlog) e escolhe a mais barata dentro do prazo prometido. Sem cotação para o destino, devolve `COTAR_NO_C7`. Salvador 40020-000 devolve `SEM_TRANSPORTADORA`. Compara com o frete cobrado na loja (R$ 27,50 Sul/Sudeste/Centro-Oeste, R$ 35,00 Norte/Nordeste).
- **Custo do pedido.** `orderSupplierCost` soma produto, NF de 4% sempre, embalagem R$ 1,50 por pedido e frete cotado.
- **4.7 · Processamento.** O pedido C7 é manual e do TITAN. A confirmação de processamento depende do código de rastreio registrado.
- **4.8 · Rastreio.** `fulfillmentDraft` valida o código (Correios: `AA123456789BR`), monta transportadora e URL e gera um rascunho de fulfillment com `notifyCustomer=false` e `writeEligible=false`. Registro idempotente por pedido; código diferente para o mesmo pedido é conflito.
- **4.9 · Notificações.** Nenhum aviso sai. O rascunho mantém a notificação ao cliente desligada.
- **4.10 / 4.12 · Monitoramento.** `monitorShipment` conta dias úteis (sem descontar feriados, então o alerta pode sair antes) e gera alertas locais: envio acima de 2 dias úteis, entrega acima do prazo da região (10 ou 21 dias úteis após envio), perto do prazo, sem movimentação há 5 dias úteis, entrega não realizada, aguardando retirada, devolvido ao remetente e extravio.
- **4.11 · Recebimento.** `receiptStatus` separa "entregue pela transportadora" de "confirmado pelo cliente".
- **4.12 · Entrega malsucedida e falta de estoque.** `failedDeliveryPlan` e `stockOutPlan` dizem o próximo passo e o responsável, sem mensagem automática.
- **4.13 · Cancelamento.** `cancellationPlan` separa antes da compra C7, comprado e não postado, postado e entregue.
- **4.14 / 4.15 · Trocas, devoluções e reembolso.** `returnPlan` cruza arrependimento de 7 dias (CDC art. 49, frete devolvido, reversa paga pela loja) com a garantia de 30 dias e as regras C7 (sem defeito vira crédito em mercadoria; defeito é trocado; produto errado pode ser corrigido, reembolsado ou virar saldo). `refundQuote` só calcula.
- **Painel.** Operações no QA mostra "Logística C7 · QA" com transportadoras, custos e regras. Pedidos reais aparecem como N/D.

## O que não está provado

Webhook Shopify, pedido real, compra real no C7, escrita de fulfillment, rastreio real, entrega física e reembolso real.

## Dependências do titular

Pagamento ao fornecedor (4.6), liberar escrita de fulfillment/rastreio na Shopify, autorizar avisos ao cliente, decidir transportadora quando o destino não tem cotação ou não tem cobertura, e o teste completo até a entrega física (4.16).
