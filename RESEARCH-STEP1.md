# Etapa 1 — pesquisa pública executada pelos agentes do DropAI

## Contrato vigente dos lotes públicos · text-v1

Correção incremental sobre `3ef391cbf61dc164d2bc47b21d9acbfedbee6029` (#40). As notas do #40 sobre JSON descrevem a versão anterior. Segundo o relato da homologação, a chamada do ATLAS teve uma busca faturável e quatro descartes por falta de citação própria. O caminho do parser é compatível com zero anotações processadas. Não se recuperou a saída do modelo. Não se sabe por que as citações faltaram, nem se as observações eram verdadeiras. Os registros anteriores não são reprocessados.

**Contrato externo.** A [referência de Responses](https://developers.openai.com/api/reference/resources/responses/methods/create) admite saída de texto. O [guia de busca](https://developers.openai.com/api/docs/guides/tools-web-search) distingue as anotações de citação da lista de fontes consultadas e define intervalos com fim exclusivo. Consultados em 29/12/2026. A documentação não garante uma citação por linha nem atribui a falta de anotações ao formato anterior.

Só os lotes predefinidos de ATLAS, TITAN e MERCURY enviam `text.format.type=text` e `include=["web_search_call.action.sources"]`. A configuração é conferida antes de reservar. Sem tentativa alternativa, execução adicional, URLs livres, ingestão de pesquisa manual ou acesso a páginas pelo Worker. Assistida, Proposta, Sonda e Pesquisa simples mantêm seus formatos. O contrato local usa campos fixos, tipos, enums e os limites de evidência já vigentes.

| Tipo de linha | Campos na ordem exigida |
|---|---|
| F · fornecedores | supplier, origin, evidence |
| P · produtos | name, supplier, sku, origin, availability, priceKind, price, evidence |

Uma linha física por observação, iniciada por F ou P seguido de barra vertical. O mesmo separador precede cada campo subsequente. Hífen sozinho representa ausência de SKU ou preço. No máximo quatro linhas e doze anotações no total. `SEM_FONTES` sozinho aceita um lote vazio, sem alegações. Não há tabelas Markdown, JSON nem bibliografia. LF e CRLF são aceitos. O parser calcula os intervalos antes de aparar espaços, rejeita controles e caracteres fora do plano Unicode básico para evitar ambiguidades de índices.

**Vínculo de evidência.** Apenas uma anotação nativa `url_citation` contida integralmente no último campo da própria linha atribui uma fonte. Pode cobrir texto da evidência ou o marcador inline do guia, com domínio e URL conferidos. Não se associa por ordem, título, domínio semelhante ou URL digitada. Citações deslocadas, sobrepostas, origem insegura, estrutura ambígua ou conteúdo perigoso bloqueiam o lote. Observações sem citação própria são descartadas. Se todas as linhas candidatas caírem, a execução falha explicitamente. As fichas e o APOLLO recebem apenas linhas aceitas, no contrato persistido de versão 1, sempre sem_prova. Uma referência clicável no detalhe da tarefa exige conferência posterior.

**Diagnóstico.** Na primeira rodada do painel, o ledger registra contagens de ações, tokens, faturáveis, formato observado, partes output_text, anotações, url_citation e forma aparente (inline ou faixa). Registra sources, URLs válidas, únicas, descartadas, excedentes e listas inválidas. N/D significa lista ausente, inclusive quando malformada. Para cada lista de busca, valida até 256 entradas type=url em memória e elimina query e fragmento. Nenhuma URL de sources é usada como citação ou armazenada por essa via. O resultado conserva somente trechos e URLs sanitizadas de observações aceitas. Sem payload, identificadores do provedor, consultas ou URLs recusadas nos diagnósticos.

| Código novo | Interpretação |
|---|---|
| TEXT_PREFIX | Tipo de linha não reconhecido para o tema |
| TEXT_FIELDS | Quantidade incorreta de campos |
| TEXT_ENCODING | Controles, linha ou Unicode ambíguos |
| CITATION_MISSING | Linha sem intervalo próprio, mesmo que existam páginas consultadas |
| OFFSETS_UNASSIGNED | Pelo menos um intervalo não cabe na evidência correspondente |

**Aceite privado futuro.** Com autorização vigente, Dot deve conferir data BRT, cota mensal, orçamento, versão e gates. Se autorizado, testar apenas uma nova pesquisa de ATLAS em nacionais-pod, conferir formato, anotações, número de linhas aceitas, link da linha e registro da ficha. Uma busca faturada, lista de páginas ou simples término da tarefa não comprova a coleta. Se não houver linha atribuída, manter o bloqueio, preservar os agregados e não repetir automaticamente. Não acionar fornecedores. Reverter com pausa, agenda e web OFF, versão QA anterior e respectivos assets com MIME por arquivo. Conservar D1 e ledger. Nenhuma migração.

**Reprodução.** Node 24, dependências do lockfile. Rodar `node --experimental-strip-types --test test/atlas-output.test.ts test/research-step1.test.ts` e `WRANGLER_SEND_METRICS=false STUDY='' npm run check`. Fixtures sintéticas, transporte interceptado. O exemplo do intervalo [69,152) usa frase sintética e a estrutura de anotação do guia. Não são resultados do ATLAS real.

Ver [planejamento incremental e orçamento](RESEARCH-NEXT.md).

## Primeira entrega vertical (QA)

- ATLAS: lotes de fornecedores nacionais, por área.
- MERCURY: lotes de produtos, por nicho.
- TITAN: lotes de fornecedores e respectivas políticas de logística.
- APOLLO: revisão local e explícita das lacunas financeiras de um lote salvo, sem chamada de rede. Não existe margem confirmada quando faltam os custos reais e demais variáveis.
- Cada tarefa continua exigindo titular verificado, preparação, confirmação individual, pausa e todos os demais gates de IA. O modo antigo de Pesquisa permanece, apenas os novos temas fixos apresentam registros estruturados. Nenhuma tarefa se distribui ou roda automaticamente.
- Um lote tem no máximo quatro observações, uma chamada Responses e até duas ações de busca pública em série. Zero observações é permitido. A ferramenta não recebe mensagens privadas, dados de clientes, credenciais, pesquisas do Dot ou históricos da loja.
- Cada observação requer citação própria da resposta, com intervalo no trecho de evidência; URLs vêm exclusivamente de anotações e passam por normalização e validação. SKU e preço explícitos exigem o mesmo literal no trecho atribuído. Origem e disponibilidade são declarações, não confirmação independente. A extração do modelo pode errar mesmo com citação: fatos comerciais, demanda, estoque, capacidade, reserva, preço final e margem não estão verificados. Os campos não preenchidos são N/D. As evidências não são instruções nem autorização.
- Persistência: resultado validado em tasks.result e consumo no ledger existentes. Sem nova migração. O painel mostra registros, links e datas de consulta; relatório de triagem deduplica fornecedor e identidade por nome ou SKU dentro dos últimos 200 lotes. Não considera as metas de 10/50 cumpridas comercialmente, nem gera shortlist/finalistas fictícios. Repetir lotes de forma escalonada e verificar as fontes antes de decidir. Nenhuma escrita Shopify, pagamento, comunicação, fornecedor externo ou ativação de venda.
- APOLLO registra valores parciais por observação e lacunas: custo, frete, tarifas/tributos, preço próprio, devoluções/CAC; não calcula contribuição com evidência insuficiente. Revisão só de tarefa concluída própria e uma vez por lote.

## Custo e sessão temporária

Nos lotes estruturados do QA, somente Luna, agenda desligada e sessão temporária do dia BRT. Com 800 tokens de saída o titular precisa confirmar novamente **US$ 0,230600 por resposta**, inclusive quando pretende obter apenas uma fonte. A reserva atômica soma US$ 0,210000 para 1.050.000 tokens de entrada, US$ 0,000600 para saída e US$ 0,020000 para até duas chamadas de ferramenta. Inclui preços longos Standard como estimativa conservadora. Um teto antigo de US$ 0,220600 é rejeitado neste fluxo. Pesquisa simples legada continua limitada a uma chamada de ferramenta, fora da extensão temporária. Com o teto padrão US$ 0,15 nenhum lote cabe.

Somente após autorização explícita de verba até US$ 1 total **no dia BRT** e revisão do PR, o operador pode preparar uma versão **QA não produtiva** com os dois bindings de texto `QA_RESEARCH_DAY=AAAA-MM-DD` (dia aprovado) e `QA_RESEARCH_USD=1.00`. O servidor aceita exatamente US$ 1, somente quando `AGENT_ENV=qa`, `AI_WEB_ENABLED=true`, `AI_SPEND_CONFIRMED=true` e o dia corrente BRT é igual ao aprovado. Depende dos gates de QA/nível/chave/rotação/assistida existentes. Não aceita um parâmetro de request para ativar essa sessão, não modifica orçamento/config/operator padrão e expira automaticamente à meia-noite BRT. A reserva atômica especial considera **todos** os custos e reservas do dia, inclusive outros agentes, com cap US$ 1 e mantém o teto mensal e de chamadas existentes, a pausa, aprovação, lease, titular, modelo e idempotência. É restrita aos novos lotes de ATLAS/MERCURY/TITAN, sem alteração do fluxo anterior. Outros modos preservam seus próprios limites. Se o valor aprovado for menor ou o dia não corresponder, não usar esta sessão.

Antes de ativar, revalidar saldo/crédito, consumo/quantidade de chamadas reais do dia e versão QA. Não ativar produção. Remover os bindings temporários e restaurar web OFF após o ensaio. O código não faz essa publicação. O teto mensal existente não é alterado. Com US$ 1 no dia e limite de 40 chamadas, apenas os lotes que couberem na reserva real poderão ser executados; não prometer 50 produtos antes da coleta. Uma chamada incerta permanece contabilizada na reserva. A sessão não altera o custo de aquisição de produtos, carteira, assinatura, ou despesas de fornecedor.

## Reconciliação e limites documentados em 29/12/2026

Base main `526aa2d9cf4c6c12cb99625c64d944b2ed4c0f0b`. Integra o código do PR #36 `80c2c15368b6ffa13b7e22dadb693efa37577829` com o PR #37 `c0d39dee0e88cd650a4c08dcb942a406bf92bdca`. O primeiro já continha os mesmos sete arquivos do ORION. O contexto do ensaio Gubo continua opt-in, sem saída remota por agente. Não há nova migração.

- [Guia de busca](https://developers.openai.com/api/docs/guides/tools-web-search) e [contrato Responses](https://developers.openai.com/api/reference/python/resources/responses/methods/create) definem `max_tool_calls` como total processado pelas ferramentas nativas numa resposta. Usamos apenas web_search, `max_tool_calls=2` e `parallel_tool_calls=false`, sem continuação. Uma primeira busca pode requerer outra consulta ou uma leitura de página. O parser admite uma segunda ação documentada sem pressupor que Luna com esforço none faça navegação. Só entram ações concluídas, com IDs distintos, primeira ação search e uma mensagem final. Mais itens, duplicação, recusa, saída incompleta, tipo desconhecido e citação sem vínculo falham. Nenhum retry.
- O limite contratual é de ações processadas. **Não existe aqui um teto monetário imposto pelo provedor nem garantia independente por modelo de igualdade entre itens de saída e buscas faturáveis**. Uma query dentro de uma ação, uma citação, uma abertura e uma busca faturável são coisas diferentes. A referência [Responses, tool_usage](https://developers.openai.com/api/reference/cli/resources/responses/methods/retrieve) define `tool_usage.web_search.num_requests` como contador de buscas faturáveis. Descontos e aberturas podem reduzir o contador. Não há acréscimo automático por open_page ou find_in_page. Referências de [preço Standard](https://developers.openai.com/api/docs/pricing/) e [contexto Luna](https://developers.openai.com/api/docs/models/gpt-6-luna). Cobrança final requer reconciliação com a conta.
- O ledger registra apenas contagens de itens por tipo, total de buscas faturáveis quando disponível, estado, tokens e custo. Guarda a reserva inteira se faltar a telemetria opcional mesmo em resposta válida. Não confundir N/D com zero. Excesso de ações/tokens, contador contraditório ou limite devolvido divergente rejeitam a resposta, mantêm pelo menos a reserva ou registram estimativa maior e suspendem os próximos lotes do dia BRT. Se o contrato do provedor falhar, o bloqueio só pode impedir a chamada seguinte. A sessão é recusada nos últimos 20 segundos para proteger a virada de data. O limite é o menor entre 40, configuração e ambiente. Logs não incluem IDs de provedor, consulta, URL, título ou saída bruta. Links sanitizados só acompanham evidências aceitas no resultado.
- O incidente anterior não teve corpo recuperado. O estimador anterior multiplicava todos os itens web pelo preço de busca e chamava qualquer falha de contagem de excesso de reserva. Exemplo sintético com 13.272 tokens de entrada e 494 de saída, taxa conservadora e arredondamento para cima em micros de USD. Uma busca faturável resulta em 13.025 micros. Duas resultam em 23.025 micros. Nenhuma combinação foi atribuída ao incidente e nenhum lançamento anterior foi reprecificado.
- As anotações url_citation usam intervalo [início, fim) no texto original dentro do valor de evidence. Marcadores inline no formato do guia só são removidos quando o domínio e o link correspondem à anotação. O restante do texto passa pelos filtros originais. Faixas sobrepostas, deslocadas para outro campo, marcação não reconhecida, indicação contraditória de disponibilidade, SKU parcial ou preço truncado não viram evidência. Os registros permanecem sem_prova, para triagem com origem e data. Sem ingestão de pesquisa manual, fichas comerciais aprovadas ou ranking.

## Homologação privada posterior

Dot deve conferir o orçamento do dia BRT, controles anteriores e autorização vigente antes de qualquer execução. Se for indispensável garantia de teto externo de faturamento por requisição, manter desligado. Em Equipe, ATLAS → Pesquisa → nacionais-pod, preparar uma tarefa nova e conferir reserva, identificador e dia antes da única aprovação. Em caso de divergência, interromper, revisar os agregados e reconciliar o consumo sem repetir. Revisão APOLLO é local, inclusive nos lotes sem margem. Não testar Gubo em paralelo com esta validação. Não promover dados nem ativar integrações.

Reversão por Dot somente após autorização. Pausar, desligar web, manter a agenda e todos os novos controles Gubo OFF, remover a sessão, restaurar o Worker QA anterior e assets com MIME por arquivo (text/html, application/javascript, text/css). Preservar registros, reservas, histórico e travas D1.

## Teste local

`npm run check` e `node --experimental-strip-types --test test/research-step1.test.ts`. Testes interceptam a única saída HTTP, verificam D1, fonte por linha, duplicações, texto hostil, preço/SKU ausentes, expiração, gates e APOLLO. Nenhuma resposta de fixture é prova comercial. O ensaio real com o modelo, formato de anotações da API, latência/restrições externas e completude de dados dependem de homologação QA separada.

## Histórico do PR #39 · triagem para as fichas de 1.8

Entrega separada sobre o PR #38. Em **Equipe → Pesquisa → Fichas de triagem**, o titular no QA pode inspecionar os lotes aceitos mesmo com web desligada e fila em pausa. A abertura apenas lê a projeção já calculada pelo servidor. Não há entrada de URL, upload, importação do estudo ou contribuição manual nesses registros. Sem nova chamada de rede a fornecedor ou modelo. Sem tabela, seed ou cópia de produto.

**Origem e consistência.** A leitura associa a tarefa de pesquisa concluída pelo agente autorizado ao lançamento web do mesmo ator, tarefa e fluxo. Exige aprovação da chamada, modelo, versão do contrato, canal, dia/hora coerentes, veredito sem_prova, indicação de resposta validada e citações datadas correspondentes ao lote. Revalida os campos pelo mesmo contrato de extração, incluindo preço literal, disponibilidade declarada, SKU e origem. Um único item inconsistente exclui o lote inteiro das fichas e impede a nova revisão local pelo APOLLO. A revisão reconfere resultado e recibo na gravação. O histórico continua disponível e pode incluir recortes vencidos. Os contadores históricos não medem elegibilidade. Esses vínculos são verificações internas de consistência. Não atestam veracidade da página nem autenticidade criptográfica do fornecedor.

**Decisões de triagem.** Validade conservadora de 24 horas desde a observação, reavaliada em cada leitura no servidor e antes da revisão. O horário exibido é o da consulta do painel. Atualizar para obter novo recorte. Limite de 200 lotes recentes, 60 fichas e quatro versões visíveis por ficha, com detecção de conflito no conjunto inteiro da janela. Agrupamento pelo nome do fornecedor e SKU literal, com pontuação preservada. Sem SKU usa apenas nome no mesmo fornecedor para agrupar indícios, sem assumir equivalência de variante. Preço de varejo, frete e aquisição não são intercambiáveis. Divergências não escolhem vencedor. Estoque comprovado, custo entregue, contribuição, CAC e margem ficam N/D.

**Limite de 1.2–1.10.** Este incremento entrega ingestão por leitura, integridade, revisão de indícios, divergências e lacunas. Faltam observações reais aceitas, validação independente das fontes, mapeamento inequívoco, capacidade, cotação, prazos, devoluções, tributos e demais custos para decisões comerciais. Nenhuma classificação de finalistas, pesquisa externa, monitoramento programado ou autorização de venda. As responsabilidades exibidas são sugestões e não disparam agentes.

**Reprodução e rollback.** Mesmos comandos do PR #38. Exercícios sintéticos em test/research-step1.test.ts, com alteração de resultado, lote vencido, laboratório isolado, vínculo de ledger, ator, colisão de SKU e conflito por modalidade de preço. A CI usa Chrome em 390 e 1440 com a interface e dados de teste. Para retirar apenas o incremento, restaurar após autorização os assets e Worker do #38, conservando o D1. Não há alteração de chaves, orçamento ou flags.

## Histórico do PR #40 · contrato JSON anterior

Este PR de consolidação parte do head do #39 `b1b2a5d4d3a62cc3ebd4c6fc2fae4bce372bb5b2` e aponta para main. Inclui o #38 e mantém ORION, Gubo, revisão local e fichas. Sem nova migração, credencial ou autorização.

Dot relatou uma execução com uma busca, uma busca faturável, 13.268 tokens de entrada e 442 de saída. A estimativa conservadora do medidor foi 12.986 micros USD. Não houve corpo disponível. O diagnóstico genérico anterior não identifica qual validação recusou a resposta. As fixtures reproduzem a forma do contrato e os agregados, nunca a saída real. O registro histórico não é reprocessado.

### Coleta pelos agentes

- ATLAS e TITAN solicitam três campos, supplier, origin e evidence. O servidor copia o nome comercial, define SKU e preço nulos e disponibilidade sem_prova. MERCURY mantém o contrato fechado de produto. Não se solicitam observações de produto para preencher um fornecedor.
- Anotações obrigatórias em cada trecho aceito. O intervalo no texto original deve estar dentro do valor de evidence. Aceita-se texto citado diretamente ou marcador correspondente ao domínio e URL da anotação. O nome comercial deve constar no trecho, assim como o item nas linhas de produto. Não se usa nome inferido do domínio. Não há fetch de URL.
- A origem ou disponibilidade apenas sugerida perde a classificação e fica sem_prova. Envio nacional não valida origem. Disponibilidade contraditória, nome ausente, SKU e preço sem literal, ausência de citação na linha ou duplicação descartam a linha. Apenas fontes de linhas aceitas entram no resultado. Valores desconhecidos continuam nulos. A validação interna verifica forma e consistência, sem garantir a veracidade da página ou detectar toda PII possível.
- O lote inteiro falha com JSON ou esquema ambíguo, chave repetida, excesso de linhas ou anotações, faixa inválida ou sobreposta, marcador divergente, fonte insegura, sinal de dado sensível ou instrução. Filtro aplicado também a linhas sem fonte. Uma resposta com linhas recusadas e nenhuma aceita falha. Uma lista vazia legítima continua sem_prova, sem candidato.
- Em Equipe, conferir a primeira rodada e o recibo do ledger. O campo audit inclui quantidades recebidas e aceitas, descartes e rebaixamentos por códigos fixos. O recibo conserva o prefixo do medidor exigido pelas fichas. Erros globais não registram conteúdo do provedor. A contagem aceita é de observações atribuídas, nunca de fornecedores homologados.

| Código | Conferência |
|---|---|
| JSON, SCHEMA, SCHEMA_KEYS, SCHEMA_TYPE, SCHEMA_EVIDENCE, COUNT | Estrutura global, chaves, tipos, limites |
| OFFSETS, OFFSETS_OVERLAP, OFFSETS_UNASSIGNED | Intervalo no texto original |
| CITATION_URL, CITATION_MARKER, CITATION_RANGE, CITATION_ENCODING | Origem e atribuição não seguras |
| TEXT_SECURITY | Bloqueio global por política de texto |
| CITATION_MISSING, TEXT_FILTER, NAME, NAME_UNCITED | Linha sem fonte própria, texto impróprio, identidade ausente ou divergente |
| ORIGIN, AVAILABILITY | Ver coluna de descarte ou rebaixamento a N/D |
| SKU, SKU_UNCITED, PRICE, PRICE_UNCITED, DUPLICATE | Identificador, preço, identidade repetida |

### Economia e aceite

A interface mostra o último lote íntegro do tema nas últimas 24 horas e alerta antes de repetir. Primeiro reutilizar a ficha e a revisão local de APOLLO. A instrução prioriza uma busca. Só a segunda ação necessária para atribuição cabe na mesma resposta. Mantida a reserva de até duas ações. Não há retry, agenda nova ou redução de garantias. Sem medição remota não há economia observada a declarar.

Capacidade financeira instantânea em lotes inteiros = mínimo entre chamadas restantes e a parte inteira do menor saldo diário e mensal dividido pela reserva por lote, nunca abaixo de zero. Não constitui autorização. As condições de execução são revalidadas no servidor. Exemplo do relato de 29/12, sujeito a alterações. Com 34 de 40 chamadas, gasto de US$ 0,040420, cap total de US$ 1 e US$ 0,230600 por reserva, há seis chamadas e cabem quatro reservas integrais se o mês permitir. Recalcular após cada liquidação. Mesmo seis respostas de quatro produtos distintos dariam apenas 24 indicações. Com o dia temporário expirado ou teto padrão de US$ 0,15 não há lote autorizado.

Verificação offline com Node 24, `node --experimental-strip-types --test test/atlas-output.test.ts test/research-step1.test.ts` e `npm run check`. O aceite remoto pelo Dot requer autorização vigente e uma nova confirmação manual. Conferir ações, cobrança, aceitas, motivos e fonte própria. Se houver falha, interromper e reconciliar, sem repetição automática. Para reversão, manter pausa, agenda e web desligadas e restaurar o Worker e os assets da versão QA anterior autorizada, com os tipos MIME indicados acima. Não restaurar ledger antigo nem eliminar tarefas.

## Diagnóstico por campo após o teste do #41

Segundo a auditoria QA de 29/12, quatro anotações nativas chegaram no texto com 19 fontes consultadas e 15 URLs únicas. O bloqueio global anterior não identifica o campo ou a categoria. As marcas, frases e motivos nos testes são sintéticos. Não se pode concluir que houve falso positivo nem recuperar o conteúdo recusado.

A instrução para ATLAS e TITAN solicita uma ou duas linhas nominais curtas, sem comandos nem contatos. Deve omitir inteiramente marcas conflitantes, sem inventar apelido. MERCURY mantém até quatro. O limite estrutural de quatro por lote permanece para compatibilidade e defesa. O prompt não é um controle de segurança.

No primeiro bloqueio, o motor devolve somente `TEXT_SECURITY_<campo>_<categoria>` além dos contadores já disponíveis. Campos fechados NAME, SUPPLIER, SKU, PRICE, ENUM_ORIGIN, ENUM_AVAILABILITY, ENUM_PRICE_KIND e EVIDENCE_CLEAN (depois de remover apenas marcadores validados). OUTPUT_SENSITIVE bloqueia antes da análise dos campos quando há risco na resposta inteira. Categorias SENSITIVE, LINK, MARKUP, CODE_INSTRUCTION, ACTION e UNCLASSIFIED. O diagnóstico não inclui palavra, trecho, URL recusada, posição, dado pessoal nem identificador do serviço. Nenhuma liberação por exceção de marca. Uma segunda leitura normalizada serve exclusivamente para recusar instruções ocultas por pontuação. As fichas recalculadas passam pela mesma política.

Um defeito local como nome curto ou frase com pontuação incompatível após checagem de segurança pode gerar descarte de linha. Qualquer risco, mesmo em linha sem fonte, impede o lote. Uma linha restante exige citação própria e continua sem_prova. O histórico e o recibo de gasto ficam intactos. A reserva permanece em 230600 micros. O teto normal de 150000 micros continua insuficiente. Nenhuma repetição automática ou migração.

Validação local com `node --experimental-strip-types --test test/atlas-output.test.ts test/research-step1.test.ts` e `WRANGLER_SEND_METRICS=false STUDY='' npm run check`. Após auditoria e autorização, observar uma única execução manual em QA, contagem, categoria e cobrança. Em caso de recusa, pausar e analisar o código agregado. Reversão pelo artefato #41 com gates desligados, sem reprocessar resposta ou alterar D1.
