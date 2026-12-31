# 1.9 e 1.10 · C7 Drop, vínculo e conferência

Avanço técnico. C7 Drop é o fornecedor manual de lançamento. Gubo POD não entra nestes três produtos. Produção continua com cron vazio e gates fechados.

## O que este código prova

- Migração 0017 cadastra o fornecedor `c7-drop` e o mapa Shopify → URL C7, custo, embalagem R$ 1,50 e NF +4%.
- O pipeline QA atribui a compra C7 ao TITAN: valida endereço, produto e fornecedor, e inclui o passo explícito de solicitar a NF de 4%. A instrução sai em nome do TITAN, o painel de Operações mostra a tarefa TITAN e o log grava `actor=TITAN`. Não chama API Gubo nem checkout C7. Compra e pagamento continuam bloqueados.
- APOLLO calcula margem com esses custos e inclui a NF de 4% por padrão.
- O conferente lê a página do produto e, como a vitrine é casca Next.js, o JSON público que a própria página carrega. Falha de parse gera alerta local. Alta de custo acima de 5% pede recálculo de margem.
- Cron só corre fora de produção e com `C7_CHECK_ENABLED=true`. O modelo QA entrega a flag desligada. `src/official.ts` não exporta `scheduled`.

## Como ligar depois

1. Aplicar 0017 no D1 de QA autorizado.
2. Manter `wrangler.official.toml` com `crons = []`.
3. Em QA, só após autorização, definir `C7_CHECK_ENABLED=true` e um cron privado. Não ligar produção.

## Dependências do titular

Confirmar custos vigentes no site, frete real e dados protegidos de pedido. A NF de 4% entra sempre no custo e na instrução de compra do TITAN. Para o TITAN concluir o pedido no C7 ainda faltam automação de navegador ou API C7, autorização de pagamento e liberação expressa de `dispatch`/`payment`/`supplierWrite`. Esta entrega não faz deploy, não lê pedido real e não compra no C7.
