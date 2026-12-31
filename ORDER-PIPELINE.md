# 4.2–4.5 e 4.13–4.15 · Pipeline de pedidos em QA/simulação

Avanço técnico offline. Não lê pedidos reais, não despacha ao fornecedor e não reembolsa no gateway.

## O que este código prova

- Pedido pago só é detectado com `test=false`, status `PAID` e captura positiva.
- Destino usa país `BR` e prefixo postal de 5 dígitos. Nome, rua, e-mail, telefone e CEP completo são recusados.
- Variante precisa existir e estar ativa no catálogo de simulação.
- A mesma chave idempotente não duplica efeito. Conteúdo divergente é conflito.
- Encaminhamento, pagamento e produção permanecem bloqueados mesmo quando a simulação fica pronta.
- Cancelamento, devolução e reembolso simulados são máquinas de estado com replay sem segundo efeito.

## O que NÃO está provado comercialmente

- Webhook Shopify autenticado, `read_orders` em produção, SKU real, endereço real, aceite do fornecedor, rastreio, estorno ou entrega.

## Dependências do titular

Qualquer pedido real, pagamento ao fornecedor ou reembolso continua exigindo autorização expressa. Este PR não abre esses gates e não faz deploy.
