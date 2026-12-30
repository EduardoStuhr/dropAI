# 47 · Como limitar custo de pesquisa por lote

Parecer técnico de 29/12/2026 para Dot e Eduardo. **NO-GO para busca externa, venda e lançamento.** Patch local baseado na árvore do #46. Nenhuma pesquisa de produto, chamada de inferência ou de faturamento, assinatura, criação de chave, deploy ou alteração de conta. O estudo usa documentação pública. [Plano de consolidação e reversão](CONSOLIDATION-47.md).

## Decisão mínima

Sugestão para avaliação de Eduardo, ainda sem autorização.

> Autorizo apenas preparar um piloto QA do Tavily Researcher, com aquisição de créditos e pagamento por uso desligados, sem cartão e teto financeiro adicional zero. Uma consulta básica manual compartilhada por ATLAS, MERCURY e TITAN, um crédito no total, sem repetição ou modelo. Os domínios e o propósito devem estar aprovados antes da consulta. Exijo encerramento diante de cobrança, credencial excessiva ou incerteza. Cadastro, emissão de chave e a primeira consulta exigem liberação própria.

A alternativa sem novo serviço é continuar com leitura local das fichas e do catálogo já autorizado. Ela não faz descoberta nacional. O piloto não foi ativado. A franquia da conta, as permissões dos sites, o consumo marginal de Worker/D1 e a possibilidade de provisionamento com custo zero continuam **N/D**. Sem prova desses pontos, parar.

## Busca independente da inferência

Um lote significa uma consulta e uma página com até cinco resultados brutos. Três perfis compartilham o mesmo lote, sem novas consultas. Comparação em USD pelo preço nominal de uso, sem deduzir franquias, sem impostos, câmbio ou custos de infraestrutura. Hipótese de um lote por dia durante 30 dias, não autorização recorrente. Estes valores representam a parcela de requisições isoladas. Preço de assinatura especial ou aquisição mínima de créditos não está incluído.

| Pesquisa | Custo nominal por lote e dia | 30 dias | Condição e retenção |
|---|---:|---:|---|
| Tavily Basic | 1 crédito, equivalente a 0,008 em PAYG | 30 créditos, equivalente a 0,240 | Researcher de preço fixo zero declara mil créditos/mês, sem cartão ou débito se PAYG desligado. Uso comercial admitido sem garantia de disponibilidade. Metadados podem ser armazenados e reutilizados internamente, respeitando os direitos do editor. |
| Brave Search, endpoint Search | 0,005 | 0,150 | Preço de 5 por mil, até 50 consultas/s. Créditos e cartão sujeitos ao cadastro. Direito de retenção exige plano personalizado, custo total N/D. Não serve como base persistente no plano comum. |
| Google Custom Search JSON | 0,005 excedente | 0,150 teórico | Fechado a novos clientes. Apenas legados, 100 consultas/dia sem tarifa de requisição, até 10 mil/dia com faturamento, transição até 01/01/2027. Nem 30 dias restantes na data de referência. Google Cloud existente não prova elegibilidade. Sem arquivo permanente presumido, respeitar cache e exclusão. |

Documentação oficial consultada em 29/12/2026

- Tavily [preços](https://www.tavily.com/pricing), [limite do Researcher](https://help.tavily.com/articles/8298987937-billing-credits-usage-limits), [contrato Basic e usage](https://docs.tavily.com/documentation/api-reference/endpoint/search), [uso comercial](https://help.tavily.com/articles/5880393096-permitted-use-customer-applications), [retenção](https://help.tavily.com/articles/1612400809-storing-caching-retaining-output) e [termos](https://www.tavily.com/terms).
- Brave [Search e FAQ sobre armazenamento](https://brave.com/search/api/). Não aplicar o preço do endpoint Answers.
- Google [vigência e cotas](https://developers.google.com/custom-search/v1/overview), [termos específicos](https://developers.google.com/custom-search/terms) e [termos gerais, seção 5](https://developers.google.com/terms).

### O que o patch realmente prova

`tools/offline/basic-search.ts` é um contrato de ensaio sem cliente HTTP nem importação pelo Worker. Suporta só o domínio reservado example.org e cinco caminhos sintéticos. O objeto desativado fixa a API, Basic, filtro estrito de domínio, uso informado, sem HTML bruto, imagens, respostas geradas ou profundidade automática. Não existe campo livre de URL, pesquisa, segredo, chave ou callback de rede. Verificação de envelope recebido em memória de até 64 KiB, duração declarada menor que 5 s, HTTP 200 sem redirecionamento e exatamente um crédito. Recusa de replay na instância, inclusive após falha. Descarta títulos e conteúdo. Devolve referências deduplicadas, com origem, observação, validade de avaliação de até 24 h, indicação de fixture e sem_prova. Os três leitores compartilham a mesma referência imutável. Sem dados no D1.

Uma futura integração precisa de um limitador real de bytes em streaming e timeout de transporte, allowlist aprovada de domínios e identificadores, validação de direitos por fonte, sessão titular, pausa, intenção e reserva atômica persistentes antes da rede. Uma só tentativa mesmo se ocorrer timeout. Bloquear se conta paga, plano ou saldo desconhecido, uso divergente ou custos de infraestrutura não cobertos. Nenhuma identidade de pessoa, dado interno, termo sensível ou chave na consulta. Sem seguir links. Confirmar independentemente a fonte primária, data, variante e condições antes de promover qualquer fato. ATLAS avalia proveniência, MERCURY confronta a identidade e TITAN avalia o vínculo com o fornecedor. Ranking e snippet não comprovam nenhum deles. A fixture não implementa esse transporte nem autoriza sua implantação.

## OpenAI e a diferença entre reserva e fatura

[Preços](https://developers.openai.com/api/docs/pricing/), [cache](https://developers.openai.com/api/docs/guides/prompt-caching/), [Responses](https://developers.openai.com/api/reference/python/resources/responses/methods/create), [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) e [busca](https://developers.openai.com/api/docs/guides/tools-web-search/), consulta documental em 29/12/2026.

O cálculo considera Standard, janela de 1.050.000 tokens, saída do aplicativo limitada a 800 e duas ações a USD 0,01 cada. Por milhão de tokens no contexto longo, Luna usa 0,20 na entrada comum, 0,02 na leitura em cache, 0,25 na gravação de 30 minutos, 0,50 na gravação de 12 horas e 0,75 na saída. Terra usa respectivamente 2,00, 0,10, 2,50, 5,00 e 7,50. Não somar as gravações à mesma entrada tarifada duas vezes. O preço por modalidade de entrada incide em subconjuntos disjuntos.

| Cenário de estresse por lote | Luna USD | Terra USD |
|---|---:|---:|
| Entrada comum, reserva anterior de duas ações | 0,230600 | 2,126000 |
| Gravação integral 30 min, nova reserva defensiva | 0,283100 | 2,651000 |
| Gravação integral 12 h, modalidade recusada | 0,545600 | 5,276000 |

A diferença de 0,052500 por lote Luna na hipótese de gravação integral de 30 min mede exposição teórica. **Não há comprovação de dívida.** Três lotes Luna independentes reservam 0,849300. Uma ação com 30 min exigiria 0,273100. O teto normal de 0,15/dia não cobre sequer uma reserva. A janela de contexto e o número de ações não são contrato de preço máximo de todos os tokens recuperados. Nenhuma sessão temporária ou média de tentativas anteriores serve como garantia. Nenhuma alteração dos limites do ambiente.

- Pesquisa web nativa bloqueada para transporte real na preparação e na execução, inclusive no caminho legado. Testes só com injeção de funções de laboratório. Nenhuma flag HTTP ou string de ambiente abre esse caminho. A reserva acima é cenário de proteção, não permissão de gasto. Para saídas menores aplica-se o limite de saída efetivo.
- Texto e funções locais preservam os controles e reservas anteriores. Ambas as rotas Responses usam `service_tier=default` em vez de herdar o projeto, `prompt_cache_options.mode=explicit`, TTL 30m, nenhum breakpoint. Esse modo sem marcação desliga gravações. `store=false` sozinho não garante isso. A proposta bloqueia resposta com tier ou identificador de modelo divergente, inclusive alias resolvido a snapshot diferente, campos de cache ou total ausentes, gravações, leituras não previstas ou uso inconsistente. Não inferir que campo ausente vale zero. A compatibilidade do modelo e dos campos retornados precisa de homologação autorizada.
- A cobrança registrada após uma resposta aceita é estimativa conservadora à tarifa longa. Fatura real, descontos, saldo e eventual diferença continuam N/D. O relatório separa estimativas de reservas e sinaliza registros web do dia sem conciliação. Resultados antigos e histórico permanecem intactos. Não há retroatividade nem reconstrução do uso ausente.
- A reserva D1 nova tem estado próprio. Enquanto não resolvida impede outra reserva, mesmo de perfil diferente e após a virada BRT. Transporte incerto ou inconsistência financeira suspende novas execuções pagas. Um desfecho sem uso verificável conserva a reserva com charge nulo. Excedente mensurável compatível com a tarifa é registrado e bloqueia continuidade. Sem desbloqueio por UI. O comportamento é deliberadamente conservador e pode exigir conciliação operacional manual. Não há migração nem reset.

### Conciliação futura pelo titular, sem acesso de faturamento no Worker

1. Conferir projeto, moeda, tier, datas e período tarifário em canal administrativo autorizado. Não copiar credencial ou dados de identidade. As APIs administrativas usam autorização própria. Neste patch, nenhuma consulta, criação de chave ou acesso à conta.
2. Confrontar [Usage](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/completions) por período e agrupamentos compatíveis de projeto, modelo e tier. Medir entrada total, leitura, gravações por duração e saída. Conferir ferramentas separadamente. Uma janela BRT de meia-noite a meia-noite cruza dois dias UTC. Para 29/12/2026, usar 29/12 03h UTC inclusive a 30/12 03h UTC exclusivo. Se só houver blocos diários UTC, não ratear por média ou atribuir a uma tarefa.
3. Conferir [Costs](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs) por projeto, moeda e item faturado, com paginação e ajustes. Separar montante da conta, preço de lista quando presente e itens sem classificação. Não deduzir dívida ou saldo de Usage. Confrontar também fatura ou painel financeiro. Sem precisão temporal ou atribuição suficiente, manter N/D.
4. Registrar evidência agregada e decisão de conciliação em trilha separada, após autorização. Não modificar recibos antigos nem liberar execução com base em contagem de testes, flag, presença de chave ou silêncio do provedor.

## Evidência local do patch

- Node 24.24.0, dependências locais do checkout do #46. `WRANGLER_SEND_METRICS=false STUDY='' npm run check` concluiu typecheck, build, 348 testes unitários e de contrato aprovados, 1 estudo privado ignorado, 40 integrações aprovadas, zero falhas. Inclui restauração de 33 tabelas descartáveis. Total 388 aprovados. Não foi feita instalação remota.
- `node --experimental-strip-types --test test/billing47.test.ts` executa os sete testes focais. O conjunto completo também cobre o bloqueio SQL de uma segunda reserva de valor comportado, telemetria web ausente, preservação dos recibos anteriores e relatórios de histórico. O lote offline usa domínios reservados. Nenhum dado de mercado foi obtido.
- Chromium local indisponível, sem binário executável. Não confundir a renderização local dos componentes e testes HTTP com a validação em navegador do runner. A CI remota do #46 passou. A do candidato 47 ainda não foi executada, pois esta entrega não altera o GitHub. Workflow local inclui a base do #46 para futura revisão autorizada.
- Para conferir o patch sem gravação em checkout limpo do commit de base, usar `git apply --check dropAI-47.patch`. O arquivo é um diff de árvore, não um commit remoto. Não inclui migração, dependência, chave ou alteração de conta.
