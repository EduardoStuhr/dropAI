# Fornecedores e produtos · 1.4–1.10

Incremento privado sobre o #42. No painel autorizado de QA, abra Equipe e chat → Pesquisa → Fichas de triagem. A seção de critérios funciona mesmo sem resultados. Consulte a ficha de produto para ver os 15 campos e os registros citados. Esta leitura usa o histórico já carregado. Não exige ligar a busca, retomar a fila ou preparar uma tarefa.

## O que é medido

O servidor reconstrói a visão a cada consulta autenticada do titular. Usa no máximo 200 registros de pesquisa da política corrente, com vínculo entre tarefa, ator, fluxo e recibo. Separa laboratório e QA. Mantém fora da lista todas as cópias de um ID repetido. Só conta um lote como vencido se fosse íntegro quando concluído e já estivesse fora da validade na consulta. Os demais recusados contam como inválidos. Datas futuras não são aceitas. A contagem histórica do motor inclui lotes antigos e não mede prontidão.

As observações valem menos de 24 horas para triagem. A primeira expiração considera todas as versões válidas. O aviso de uma hora é uma regra local de revisão, sem alarme externo. A tela indica o horário da consulta em Brasília. É preciso atualizar a leitura para reavaliar os prazos. Mostra até 60 grupos priorizando alertas e vencimento, quatro registros recentes por grupo. Os conflitos são avaliados antes desse corte. Uma página sem SKU não se une a outra por semelhança textual de variante.

A diferença em centavos é entre duas citações seguidas. Exige o mesmo fornecedor, SKU exato, identidade de produto sem conflito, apenas uma URL por versão, mesma URL normalizada, datas distintas sem empate e preço da mesma categoria de aquisição ou varejo em BRL. O URL normalizado perde parâmetros e fragmento. Não prova condições comerciais iguais, quantidade ou desconto. Fretes não são comparados por falta de serviço e destino. Valores de páginas diferentes continuam visíveis como divergência e não produzem diferença numérica. A projeção devolve domínios sem caminho nem parâmetros. Uma observação mais recente sem preço ou disponibilidade não herda o valor antigo.

## Limites e critérios para avanço

| Item | Entregue nesta leitura | Evidência que ainda falta |
|---|---|---|
| 1.4 Disponibilidade | Indica ausência de SKU, indisponibilidade anunciada, conflito ou perda de informação | MERCURY e TITAN precisam de variante, quantidade ou capacidade de produção, reposição, reserva, descontinuação e vigência na fonte operacional |
| 1.5 Custo | Compara preços citados por tipo, sem cálculo de margem | TITAN e APOLLO precisam de preço unitário datado, volume, descontos, mínimo, processamento, embalagem, personalização e adicionais |
| 1.6 Fretes e prazos | Frete permanece separado do preço e N/D na ficha | TITAN precisa de origem e destino autorizados nas cinco regiões, serviço, cobertura, preparo, postagem, prazo, rastreio, exceções, reversa e frete grátis |
| 1.7 Políticas | Critérios visíveis para revisão | TITAN, IRIS e SENTINEL precisam de documento vigente para troca, devolução, garantia, dano, atraso, extravio, cancelamento, reembolso, reversa, nota, embalagem e uso de marca. Revisão humana obrigatória |
| 1.8 Seleção | 15 campos por produto. Só nome, SKU existente e fornecedor podem constar como citados. Seleção bloqueada | Vincular provas de demanda, custos, preço próprio, margem, disponibilidade, prazo, imagens, especificações, devolução, fiscal e logística. Obter decisão humana expressa |
| 1.9 Shopify | Vínculo N/D, sem leitura adicional ou escrita | MERCURY e TITAN devem conferir SKU, variante, localização, frete, proprietário único do fulfillment, roteamento e rastreio sem duplicidade |
| 1.10 Automação | SENTINEL e NEXUS têm critérios de revisão e alertas determinísticos na consulta | Sem monitor de comunicação do fornecedor ou prova de rentabilidade. Atualizações periódicas, suspensão de oferta na loja, recálculo, histórico operacional e escrita dependem de homologação e autorização separadas |

A ausência de comunicação com o fornecedor é desconhecida. Rejeição de lote e vencimento não significam indisponibilidade de um serviço. O estado bloqueado é interno à triagem. Nenhum produto é ativado, suspenso ou alterado na Shopify. O usuário continua responsável pelas autorizações comerciais e pela etapa 1.11.

## Reprodução e reversão

- Node 24, dependências do lockfile e estudo privado ausente. Rodar `node --experimental-strip-types --test test/atlas-output.test.ts test/research-step1.test.ts test/review.test.ts` e `WRANGLER_SEND_METRICS=false STUDY='' npm run check`.
- As observações sintéticas estão restritas aos testes. O teste de interface usa SSR e, na CI pública, Chrome a 390 e 1440 px com foco, abertura das seções, sete critérios, quinze campos e checagem de largura. A única mudança no workflow inclui a base empilhada do PR.
- Sem migração, novo serviço, agendamento ou permissão. Reverter ao pacote completo do #42, sem editar D1. Em eventual homologação separada, preservar os tipos de assets text/html, text/css e application/javascript. Manter pausa e gates OFF. Não transportar a exceção diária de custeio para o dia seguinte.
