# 2.5 e 2.10 · Custo e margem por SKU

Avanço técnico offline da calculadora APOLLO. Não define preço comercial, regime fiscal nem tarifa contratada.

## O que este código prova

- Cálculo determinístico por SKU em centavos e pontos-base.
- Insumos obrigatórios: custo do produto, frete do fornecedor, embalagem, Shopify, gateway percentual e fixo, tributo placeholder, CAC, reserva de devolução e margem alvo.
- Regime fiscal é rótulo configurável. A alíquota nunca é inferida.
- Sem preço informado, a calculadora propõe o menor preço em centavos que atinge a margem alvo após arredondamento.
- Campo ausente permanece N/D. Zero só entra quando digitado.
- O painel mostra o resultado em somente leitura: nada é gravado, enviado aos agentes ou tratado como cotação.

## O que NÃO está provado comercialmente

- Custo vigente, frete vigente, taxa contratada, regime com o contador, CAC real ou preço aprovado.
- Conciliação financeira, recebimento ou lucro.

## Dependências do titular

Eduardo e o contador precisam informar regime, alíquotas, tarifas de gateway/Shopify, CAC aceitável e preço de venda. Até lá os campos ficam vazios.
