# Fase 1 · integração de pesquisa privada

30/12/2026 BRT · **NO-GO**. Uma única proposta contra main. Sem migração, rollout ou chamadas reais. Esta revisão substitui a orientação anterior de que Tavily só existia no laboratório. O contrato sintético do 47 continua isolado. Esta branch contém transporte de verdade desligado por padrão.

## Resolução de #36–46

Base main `526aa2d9cf4c6c12cb99625c64d944b2ed4c0f0b`. A ponta [#46](https://github.com/EduardoStuhr/dropAI/pull/46) inclui a cadeia #37–46, 13 commits à frente. Para os 10 conflitos com #36 foi mantida a árvore do #46 `337d9d47064a0cd787125e9e8bfb63e1ef1ca4e0` no commit de reconciliação `6d5589c80fe5912c03bc6584dc4dae31059b3167` com dois pais. O commit seguinte `e96a392ea1a4b781598d09fad4f638314981a95c` reproduz a árvore auditada do patch 47 `2c4a7c78f84717036e1fe9a52e303f2c365d6e62`. Nenhuma modificação das branches de origem. O [plano anterior](CONSOLIDATION-47.md) descreve o ponto de partida.

| Caminho divergente de #36 | Decisão e prova reproduzível |
|---|---|
| .github/workflows/check.yml | Conservar main e as bases empilhadas, runner público Ubuntu, Node 24, leitura apenas. |
| RESEARCH-STEP1.md | Histórico dos testes. Para custos prevalecem [47](RESEARCH-47.md) e o bloqueio no backend. |
| src/Hub.tsx | Preservar lote, descartes agregados, tarefas e passagem local. |
| src/agents/Control.tsx | Taxas por lote e sessão, bloqueios, fichas, diagnóstico e revisão local. |
| src/agents/research.ts | Conservar temas e validação por campo. Texto com citações nativas substitui o formato JSON que perdia vínculos. |
| src/agents/responses.ts | Contar uso e ações separadamente, sem aceitar saída incompatível. Testes atlas-output, billing47 e agent-contract. |
| src/agents/runtime.ts | Preservar revisão APOLLO e reaproveitamento por seis perfis com recibos íntegros, sem duplicar custos. |
| src/engine.ts | Manter reserva SQL, limites, pausa, agenda, autorização e trava de faturamento N/D. |
| test/editorial.test.ts | Manter testes originais e cobertura adicional de agenda, revogação e ausência de coleta. |
| test/research-step1.test.ts | Exercitar temas, citações por linha, teto BRT, expiração, concorrência, contrato evoluído, vigência e quarentena. |

Nos demais cinco caminhos alterados pelo #36 os blobs de #36 e #46 são iguais. ACADEMIA.md, src/agents/answer.ts e os testes agent-contract, real-only e review. A equivalência é de objetivos operacionais, não a reativação da antiga tarifa ou de permissões. Os 120 itens permanecem intactos. Não reaplicar #36 isoladamente.

## Piloto de uma consulta compartilhada

[Contrato Search](https://docs.tavily.com/documentation/api-reference/endpoint/search) e [cobrança Researcher](https://help.tavily.com/articles/8298987937-billing-credits-usage-limits), conferidos em 30/12/2026. Basic usa um crédito. O plano gratuito informa mil créditos mensais e ausência de cobrança com PAYG desligado. Esta entrega não consultou saldo, plano, cartão ou direitos de conta. A declaração do titular é pré-condição manual, não atestado emitido pela API. Não usar conta com possibilidade de débito, cartão, recarga ou cota compartilhada sem controle. Se faltar evidência, permanecer OFF.

Somente após auditoria, permissão separada de QA e conferência feita por Eduardo ou Dot, no Worker **dropai-qa** com D1 isolado, Access do titular e sessão Admin. Não colar segredo em chat, arquivo, cliente, log ou repositório.

| Binding | Condição privada |
|---|---|
| TAVILY_API_KEY | Único novo secret_text da conta Researcher, obtido pelo titular na área API Keys do Tavily. Sem modo anônimo. |
| TAVILY_ACCOUNT_ATTESTATION | Valor exato `RESEARCHER_PAYG_OFF_NO_CARD_FREE_CREDIT` somente após verificar plano, ausência de cartão e PAYG, cota livre e custo incremental zero. |
| TAVILY_RESEARCHER_CHECKED_AT | Instante UTC real da conferência em YYYY-MM-DDTHH:mm:ssZ, validade 30 minutos, com tempo para completar a chamada. |
| TAVILY_QA_ENABLED | false no template. true apenas na janela manual autorizada. |

Exige AGENT_ENV qa, QA_ACCESS_AUTH_ENABLED true, MAX_LEVEL e controle 2, fila temporariamente retomada, agenda OFF e seis perfis habilitados. Manter IA, web OpenAI, legado, cron, escrita e demais fornecedores OFF. O teste não precisa de OpenAI. Não usar a antiga extensão diária. Os limites padrão de US$ 0,15/dia e US$ 4,50/mês não são ampliados.

**Caminho de auditoria.** Equipe → Conectividade → ATLAS · descoberta nacional. O titular confirma uma tentativa de pesquisa sobre oferta brasileira sob demanda. POST /api/engine, operação tavilyBasic, UUID e confirmação fechada. O cliente não define consulta, preço, domínio ou chave. Backend envia um único POST https://api.tavily.com/search com Basic, country brazil, até dez resultados, auto_parameters=false, include_usage=true, sem resposta gerada, mídia, conteúdo bruto, paginação, redirects ou repetição. Tempo 8 s e resposta até 64 KiB em streaming.

Um único INSERT condicional na chave exclusiva qa/research/tavily/basic-v1 de records reserva um crédito antes da rede. Não expira com dia, sessão, alteração de chave ou reinício. O valor inicial é condição da atualização final. Mesmo duas intenções diferentes não conseguem obter duas reservas. Sem interface de reset. Resposta aceita exige HTTP 200 JSON, consulta correspondente, request_id UUID, usage.credits inteiro igual a 1 e resultados no contrato. O recibo do titular separa créditos reportados de reserva. Divergência, interrupção, transporte ou dados incertos não produzem fontes e impedem reenvio. Reserva sem conclusão vira INCERTO na leitura. Conciliar manualmente com o painel Tavily. Restaurar gates OFF e pausa após o evento, mesmo se vazio ou inválido.

Somente o domínio comercial .com.br aceito, sua posição e sinais lexicais fechados sobrevivem. Descarta subdomínios arbitrários, nomes pessoais em textos, títulos, caminhos, parâmetros e conteúdo. Sem visitar URLs. O domínio é referência ao índice, não citação da página original. Em 24 horas a análise expira, sem apagar o recibo. ATLAS compara domínios com fichas vigentes, MERCURY identifica códigos citados, TITAN qualifica menções de logística, APOLLO mantém margem N/D, SENTINEL retém sem prova e NEXUS aponta o próximo requisito. Cálculos de leitura locais, sem gravar tarefa de IA, catálogo ou shortlist. Nenhum resultado entra no contador de fornecedores homologados. Não é possível prometer 10 fornecedores, 50 candidatos, 10 selecionados ou 3 finalistas com essa tentativa.

## Verificação e reversão

Node 24, npm ci --no-audit --no-fund e WRANGLER_SEND_METRICS=false STUDY='' npm run check. Testes isolados em test/pilot.test.ts e test/access-http.mjs. Verificar corrida, reinício, falha de persistência, expiração, permissão, CSRF, pausa durante leitura, respostas erradas e ausência de egress. A CI não homologa contas.

Reversão de código somente mediante autorização. Manter pausa e flags OFF, preservar D1 incluindo a reserva, restaurar conjuntamente Worker e assets da última versão homologada, conferir tipos text/html, application/javascript e text/css. Não reabrir a busca antiga, não restaurar banco sobre recibo novo nem usar D1 distinto para repetir. QA #43 permanece o último estado informado por Dot. Produção fora do escopo.
