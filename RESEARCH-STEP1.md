# Etapa 1 — pesquisa pública executada pelos agentes do DropAI

## Primeira entrega vertical (QA)

- ATLAS: lotes de fornecedores nacionais, por área.
- MERCURY: lotes de produtos, por nicho.
- TITAN: lotes de fornecedores e respectivas políticas de logística.
- APOLLO: revisão local e explícita das lacunas financeiras de um lote salvo, sem chamada de rede. Não existe margem confirmada quando faltam os custos reais e demais variáveis.
- Cada tarefa continua exigindo titular verificado, preparação, confirmação individual, pausa e todos os demais gates de IA. O modo antigo de Pesquisa permanece, apenas os novos temas fixos apresentam registros estruturados. Nenhuma tarefa se distribui ou roda automaticamente.
- Um lote tem no máximo quatro observações, uma chamada Responses e uma busca pública. Zero observações é permitido. A ferramenta não recebe mensagens privadas, dados de clientes, credenciais, pesquisas do Dot ou históricos da loja.
- Cada observação requer citação própria da resposta, com intervalo no trecho de evidência; URLs vêm exclusivamente de anotações e passam por normalização e validação. SKU e preço explícitos exigem o mesmo literal no trecho atribuído. Origem e disponibilidade são declarações, não confirmação independente. A extração do modelo pode errar mesmo com citação: fatos comerciais, demanda, estoque, capacidade, reserva, preço final e margem não estão verificados. Os campos não preenchidos são N/D. As evidências não são instruções nem autorização.
- Persistência: resultado validado em tasks.result e consumo no ledger existentes. Sem nova migração. O painel mostra registros, links e datas de consulta; relatório de triagem deduplica fornecedor e identidade por nome ou SKU dentro dos últimos 200 lotes. Não considera as metas de 10/50 cumpridas comercialmente, nem gera shortlist/finalistas fictícios. Repetir lotes de forma escalonada e verificar as fontes antes de decidir. Nenhuma escrita Shopify, pagamento, comunicação, fornecedor externo ou ativação de venda.
- APOLLO registra valores parciais por observação e lacunas: custo, frete, tarifas/tributos, preço próprio, devoluções/CAC; não calcula contribuição com evidência insuficiente. Revisão só de tarefa concluída própria e uma vez por lote.

## Custo e sessão temporária

O pior caso já previsto para Luna permanece US$ 0,220600 por busca, com 1.050.000 tokens de entrada reservados, 800 de saída e custo de uma busca. Não é estimativa do custo observado, nem foi reduzido. A conta e modelo devem ser confirmados externamente pelo titular; não se usa Terra na sessão quando sua reserva exceder o limite. Com o teto padrão US$ 0,15, a busca continua bloqueada.

Somente após autorização explícita de verba até US$ 1 total **no dia BRT** e revisão do PR, o operador pode preparar uma versão **QA não produtiva** com os dois bindings de texto `QA_RESEARCH_DAY=AAAA-MM-DD` (dia aprovado) e `QA_RESEARCH_USD=1.00`. O servidor aceita exatamente US$ 1, somente quando `AGENT_ENV=qa`, `AI_WEB_ENABLED=true`, `AI_SPEND_CONFIRMED=true` e o dia corrente BRT é igual ao aprovado. Depende dos gates de QA/nível/chave/rotação/assistida existentes. Não aceita um parâmetro de request para ativar essa sessão, não modifica orçamento/config/operator padrão e expira automaticamente à meia-noite BRT. A reserva atômica especial considera **todos** os custos e reservas do dia, inclusive outros agentes, com cap US$ 1 e mantém o teto mensal e de chamadas existentes, a pausa, aprovação, lease, titular, modelo e idempotência. É restrita aos novos lotes de ATLAS/MERCURY/TITAN, sem alteração do fluxo anterior. Outros modos preservam seus próprios limites. Se o valor aprovado for menor ou o dia não corresponder, não usar esta sessão.

Antes de ativar, revalidar saldo/crédito, consumo/quantidade de chamadas reais do dia e versão QA. Não ativar produção. Remover os bindings temporários e restaurar web OFF após o ensaio. O código não faz essa publicação. O teto mensal existente não é alterado. Com US$ 1 no dia e limite de 40 chamadas, apenas os lotes que couberem na reserva real poderão ser executados; não prometer 50 produtos antes da coleta. Uma chamada incerta permanece contabilizada na reserva. A sessão não altera o custo de aquisição de produtos, carteira, assinatura, ou despesas de fornecedor.

## Teste local

`npm run check` e `node --experimental-strip-types --test test/research-step1.test.ts`. Testes interceptam a única saída HTTP, verificam D1, fonte por linha, duplicações, texto hostil, preço/SKU ausentes, expiração, gates e APOLLO. Nenhuma resposta de fixture é prova comercial. O ensaio real com o modelo, formato de anotações da API, latência/restrições externas e completude de dados dependem de homologação QA separada.
