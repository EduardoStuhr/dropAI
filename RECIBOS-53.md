# 53 · Decisão privada por recibos oficiais

Base main `b2156df4c8c6628bee5195af9f4edd889d947758`. Em 30/12/2026, o Dot informou dois lotes com filtro total, Afflux (SaaS fiscal) e Hoxus (ERP) fora da seleção, nenhum finalista e Shopify sem retrato. Esses relatos não foram inseridos como resultados de pesquisa. O aviso de incompatibilidade da Gubo com **frete por mercado**, relatado pelo operador a partir de Shopify Admin → Apps, bloqueia logística e checkout. Exigir revisão explícita da compatibilidade antes de alterar a regra. Nenhuma configuração da loja foi modificada.

## Conferência sem consultas externas

O painel privado em Pesquisa oficial usa o GET /api/engine já autenticado. A propriedade review é derivada no servidor das mesmas projeções sourcing, catalog e shop. A leitura local pode ocorrer com fila pausada. Não há nova tarefa, chamada de modelo, nova tabela, comando de aprovação ou reserva. Ausência de operador habilitado ou conciliação Tavily pendente retém o parecer. A atualização da tela apenas reavalia os dados já presentes, sem renovar fontes.

| Responsável | Origem e vínculo | Regra de decisão |
| --- | --- | --- |
| ATLAS · 1.2 | Índice Basic v2 do mês UTC, recibo, lote, posição, URL sanitizada e instante na seção de origem | Distingue páginas únicas vigentes por 24 h de fornecedores. Exclui sinais de software, ERP, SaaS, conteúdo editorial e bloqueios de permissão. Não presume demanda. |
| MERCURY · 1.3 | Catálogo Gubo completo v2, revisão, horário e dois SKUs separados. Retrato DRAFT vigente com conferência de escopos, mesma variante, horário e validade do vínculo exato do PR52 | V1 expirado permanece histórico. Não cruzar por nome ou SKU textual do índice. Sem Gubo vigente não há ficha. Sem Shopify vigente não há vínculo. |
| TITAN · 1.4 e 1.6 | Disponibilidade booleana POD e cotação da mesma revisão de catálogo, SKU permitido, uma unidade, CEP 01310-100, serviço, preparo, transporte e validade | A cotação não migra para um catálogo renovado. A ficha vence no primeiro vencimento aplicável. Saldo Shopify, capacidade e reserva do fornecedor são distintos. |
| APOLLO · 1.5 | Centavos BRL em referência e cotação aplicável | Aquisição, frete liquidado, processamento, taxas, tributos, retornos, CAC, venda, custo entregue e margem continuam nulos. Nenhum dos três contratos fornece a série liquidada revisada exigida por src/validation/finance.ts. Não aplicar médias nem somar cotação à referência como custo final. |
| IRIS · 1.7 | Aviso operacional datado e [termos do fornecedor já registrados](GUBO-51.md) | Política própria pendente. Regras B2B não aprovam política de consumo. Não presumir cobertura de outros mercados. |
| NEXUS · 1.8 | Quinze campos de src/agents/monitor.ts mais vínculo DRAFT, capacidade, despacho nacional, custos completos, CAC e compatibilidade | Mostrar pendências por variante. Faltam contratos comerciais para fechar o conjunto. Seleção e finalistas permanecem vazios. Nada altera checkout, produto ou fornecedor. |

## Diagnóstico dos filtros

No painel, expandir **ATLAS · Triagem e motivos dos descartes** e comparar tema, hora e recibo com o lote. FILTERED só é consistente com retorno não vazio, nenhuma URL aceita e ao menos um descarte contado. EMPTY significa zero linhas devolvidas. Um ERP pode passar o filtro técnico de URL e ser excluído comercialmente depois. Não confundir as duas decisões.

Cada resultado conta uma única vez pela primeira regra aplicável em src/agents/index-evidence.ts.

1. PRIVACY inclui marcas de segredo, contato, dados fiscais ou sequências de sete dígitos no trecho. Um código numérico longo também pode acionar esse filtro.
2. URL inclui origem fora do formato HTTPS comercial .com.br admitido, subdomínios não permitidos, caminhos pessoais, codificados ou fora do vocabulário fechado. Uma página de item com texto livre no caminho pode cair aqui.
3. CONTENT inclui corpo vazio, tamanho excessivo, marcação ou instrução suspeita.
4. DUPLICATE conta endereço já aceito no mesmo lote após limpeza. Sozinho não explica filtro total.

Sem as contagens de produção não é possível atribuir os dois lotes a uma regra específica. Não se guardam trechos ou endereços recusados. O Work não acessou o D1 oficial. Se o mês tiver virado, o Dot pode conferir **somente no backup local autorizado**, sem recuperar conteúdo comercial, com a consulta de leitura abaixo.

```sql
SELECT json_extract(value,'$.batch') AS tema,
       json_extract(value,'$.at') AS instante_ms,
       json_extract(value,'$.rejected.PRIVACY') AS privacidade,
       json_extract(value,'$.rejected.URL') AS endereco,
       json_extract(value,'$.rejected.CONTENT') AS conteudo,
       json_extract(value,'$.rejected.DUPLICATE') AS repeticao
FROM records
WHERE name GLOB 'production/research/tavily/v2/*'
  AND json_extract(value,'$.phase')='CONCLUIDO'
  AND json_extract(value,'$.reason')='FILTERED'
ORDER BY instante_ms;
```

## Próximos temas já cadastrados

A consulta atual de ATLAS mistura fabricante e documentação de API. Isso pode favorecer plataformas de software. É uma hipótese sobre a relevância, sem evidência de que tenha causado o filtro técnico. O painel sugere o primeiro tema de produto ainda disponível e, na ausência dele, o de fornecedor. Temas concluídos ficam fora das opções mesmo após a virada de quota UTC. O texto enviado pelo transporte não mudou.

- Se produtos-mesa estiver disponível, priorizar ficha de variante, código e catálogo de fábrica no site do fabricante. Separar pesquisa de software.
- Se nacionais-tech estiver disponível, buscar catálogo próprio de fabricante nacional com atacado e expedição direta. Avaliar documentação técnica em etapa posterior, após revisão da entidade e da permissão.
- Não repetir lotes concluídos, abrir endereços externos, ampliar a lista de rotas ou relaxar filtros. Nenhuma sugestão é autorização.

## Verificação e reversão

Node 24, dependências do lockfile, `npm run check`. Testes focais em test/receipt-review.test.ts, test/official-http.mjs e test/variant-ui.test.ts, com dados sintéticos locais e transporte interceptado. Cobrem expiração, recusa de promoção, mesma revisão, divergência de CEP/SKU, repetição sem efeitos, zero e N/D, papéis e filtros. Sem migração. Para reverter, manter pausa, agenda e provedores OFF e retornar à versão auditada anterior sem alterar recibos. Preservar a exclusão dos temas já concluídos na conferência operacional, pois a versão anterior só os exclui no ciclo mensal.
