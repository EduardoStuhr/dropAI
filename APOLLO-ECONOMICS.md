# 2.5 e 2.10 · Custo, margem e controle financeiro APOLLO

Avanço técnico offline da calculadora APOLLO. Não define preço comercial, regime fiscal nem tarifa contratada.

## O que este código prova

- Cálculo determinístico por SKU em centavos e pontos-base.
- Insumos obrigatórios: custo do produto, frete do fornecedor, embalagem, Shopify, gateway percentual e fixo, tributo placeholder, CAC, reserva de devolução e margem alvo.
- Regime fiscal é rótulo configurável. A alíquota nunca é inferida.
- Sem preço informado, a calculadora propõe o menor preço em centavos que atinge a margem alvo após arredondamento.
- Campo ausente permanece N/D. Zero só entra quando digitado.
- O painel mostra o resultado em somente leitura: nada é gravado, enviado aos agentes ou tratado como cotação.
- A fase 2 calcula lucro por SKU × Pix/cartão × zona de frete, com NF 4%, embalagem R$ 1,50, reserva 5%, Shopify Advanced 0,6% ou Basic 2%, e taxas sobre preço + frete cobrado.
- Frete final C7: zona 1 Sul, Sudeste e Centro-Oeste (SP, RJ, MG, ES, PR, SC, RS, DF, GO, MT, MS) cobrado R$ 27,50, custo padrão R$ 27,31, 5–10 dias úteis. Zona 2 Norte e Nordeste (AC, AL, AP, AM, BA, CE, MA, PA, PB, PE, PI, RN, RO, RR, SE, TO) cobrado R$ 35,00, custo padrão R$ 34,26, 7–21 dias úteis. Os custos reais permanecem editáveis.
- Orçamento mensal R$ 100: R$ 80 giro, R$ 20 devoluções, R$ 0 anúncios. Compra C7 só após pagamento aprovado.
- Produção continua com a calculadora vazia e o bloco APOLLO em N/D. A tabela da fase 2 aparece só fora do painel oficial.

## O que NÃO está provado comercialmente

- Custo vigente, frete vigente, taxa contratada, regime com o contador, CAC real ou preço aprovado.
- Conciliação financeira, recebimento ou lucro.

## Dependências do titular

Eduardo e o contador precisam informar regime, alíquotas, tarifas de gateway/Shopify, CAC aceitável e preço de venda. Até lá os campos ficam vazios.
