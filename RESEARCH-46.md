# Pesquisa por variante e calendário condicionado · PR 46

Base [#45](https://github.com/EduardoStuhr/dropAI/pull/45), commit `e2bd51900980e2aecfe8866254c4cc1f2dd2051a`. Decisão técnica de 29/12/2026. **NO-GO.** O PR não muda modelos, verba, permissões, segredos, cron ou flags dos ambientes. Sem implantação, consulta real de catálogo ou teste de faturamento. A interface descrita é da branch.

## Que pergunta os agentes conseguem responder?

Dentro de uma leitura autorizada da própria marca, ATLAS pode contar produtos e variantes da página e identificar coincidências com citações já guardadas. MERCURY separa os códigos de produto, cor e tamanho e aponta conflitos. TITAN distingue o sinal de disponibilidade da capacidade, quantidade, reserva e frete ainda ausentes. O processamento usa regras em memória. São três análises sobre a mesma página com zero requisições adicionais a provedores e zero tokens. O custo da recuperação em si exige confirmação separada.

A amostra da marca não descobre o mercado nacional. Um código igual em duas origens é pista para conferência. Não comprova equivalência física, país de fabricação, fornecedor homologado ou demanda. Nenhuma variante passa ao cadastro, à agenda ou à memória dos modelos por essa via. Um catálogo vazio só descreve a página retornada.

## Contrato optativo de recuperação

Em uma futura janela autorizada pelo titular, em **Pedidos → Gubo · Sandbox**, marcar **Incluir triagem local de variantes** antes da consulta de catálogo. O controle começa desmarcado e é limpo ao terminar. Não executar durante esta auditoria. O fluxo antigo de leitura continua separado.

1. O Worker exige QA, Access do titular, Admin, origem e JSON válidos, gates de sandbox e escopo confirmados, chave TEST, pausa desativada e agenda desligada. O servidor valida os três perfis habilitados. A solicitação em `/api/procedures` reaproveita `guboRead`, UUID, cenário `catalog` e confirmação `GUBO_CATALOG_TRIAGE_ONCE`. Nenhum URL, identificador de item, modelo, CEP, cursor ou cabeçalho é fornecido pelo cliente.
2. No máximo uma tentativa de triagem por dia UTC, dentro das três tentativas compartilhadas do leitor e do intervalo de 60 s. O contador e a intenção são consumidos antes da rede. Sem reembolso de quota em falha ambígua, retry, agendamento ou caminho alternativo. Só são escritos controles técnicos em quota. Distinguir UTC da janela BRT do ledger de IA.
3. Duas leituras GET em `https://api.gubo.com.br/v1` no caminho completo, primeiro `/conexao`, depois `/catalogo/variantes?limite=10`. Cada resposta tem limite de 128 KiB verificado no fluxo de bytes, UTF-8 estrito, HTTP 200, JSON, cabeçalho de teste e timeout de transporte de 15 s. Sem redirecionamento, Location, paginação ou chamada de frete. A chave deve ter `catalogo:ler`. O leitor também aceita o escopo preexistente `fretes:cotar`, sem exercê-lo na triagem. Nenhum escopo adicional.
4. Validar até dez variantes e rejeitar o lote inteiro em composição de SKU inconsistente, repetição, colisão de alias ou contrato inválido. O alias privado fica no servidor. Usar centavos de BRL por unidade como referência. A data é a da consulta, não a de atualização na fábrica. Mais páginas são sinalizadas, nunca seguidas.
5. O índice local usa até 20 recibos recentes de Pesquisa com até 16 KiB de resultado por tarefa, da política vigente, nas últimas 24 h. Reutiliza a validação de procedência e citação das fichas. Quarentena para recibos inválidos. Não há busca por similaridade. O limite de 60 fichas pode truncar o índice, caso em que a comparação fica N/D. Um SKU de catálogo com tamanho literal ÚNICO permanece válido na Gubo, mas fora do contrato ASCII de citação web. Não remover acentos ou substituir identificadores.
6. Exibir a triagem até o primeiro vencimento aplicável, no máximo cinco minutos. Ocultar ao sair da aba, mudar controle ou encerrar a visualização. Não salvar o lote, o texto rejeitado ou credenciais. Disponibilidade sem unidades não gera saldo. Origem nacional, demanda, estoque, frete, custo de aquisição e margem permanecem N/D.

## Fontes e limites independentes da IA

Documentação oficial consultada em 29/12/2026. Não houve consulta à conta ou aos produtos.

| Fonte | O que o contrato permite avaliar | Custo, limites e decisão |
|---|---|---|
| [Gubo API](https://gubo.com.br/docs-api), [catálogo](https://gubo.com.br/docs-api/catalogo), [teste](https://gubo.com.br/docs-api/modo-teste), [convenções](https://gubo.com.br/docs-api/convencoes) | Catálogo e preços de referência da própria marca também no modo de teste. A documentação orienta sincronização diária. | Sem taxa de conexão ou mensalidade de API publicada. GET até 300/min por chave, 600/min por loja e 600/min por IP, sujeitos ao limite aplicável. Isso não garante preço marginal zero por consulta nem quota remanescente. Confirmar termos da conta, permissão e infraestrutura antes de usar. Sem revenda de dados. |
| [Workers](https://developers.cloudflare.com/workers/platform/pricing/) e [D1](https://developers.cloudflare.com/d1/platform/pricing/) | Worker e banco já existentes. Leituras e controles técnicos também usam recursos. | Free publicado de 100 mil requisições dinâmicas/dia, 10 ms de CPU por invocação, D1 de 5 milhões de linhas lidas e 100 mil escritas/dia com 5 GB totais. Workers Paid mínimo USD 5/mês com excedentes possíveis. Plano, uso global, CPU real e custo marginal da conta N/D. LIMIT não limita linhas varridas. Não provisionar. |
| [Mercado Livre Trends](https://developers.mercadolivre.com.br/pt_br/publicacao-de-produtos/tendencias) | Interesse de busca agregado e periódico, sem prova de custo ou venda da variante. Referência oficial indexada, leitura integral direta indisponível nesta consulta. | Token e autorização ausentes deste escopo. Tarifa, limites e direito de retenção N/D. Nenhuma integração habilitada. |
| [Google Trends API](https://developers.google.com/search/apis/trends) | Dados de interesse em acesso alfa limitado. | Acesso, custo e quota N/D. Sem cadastro ou coleta. |
| Acervo de citações do #44 | Releitura local por quem já tem acesso. Sem nova visita à fonte. | Zero requisição de provedor comercial ou modelo. Consumo Worker e D1 depende da conta. Citações vencidas não são renovadas pela leitura. |

## Quanto pode custar um lote?

Preços de referência em USD por milhão de tokens, sem impostos ou câmbio. Fontes oficiais de 29/12/2026 — [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna), [Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra), [nano](https://developers.openai.com/api/docs/models/gpt-5.4-nano), [tabela](https://developers.openai.com/api/docs/pricing/), [Flex](https://developers.openai.com/api/docs/guides/flex-processing), [cache](https://developers.openai.com/api/docs/guides/prompt-caching/), [descontinuações](https://developers.openai.com/api/docs/deprecations/).

| Modelo e serviço | Janela / saída máxima documentada | Entrada / saída curta | Entrada / saída longa usada na conta |
|---|---:|---:|---:|
| GPT-6 Luna Standard | 1.050.000 / 128.000 | 0,10 / 0,50 | 0,20 / 0,75 |
| GPT-6 Luna Flex, somente estudo | 1.050.000 / 128.000 | 0,05 / 0,25 | 0,10 / 0,375 |
| GPT-6.1 Terra Standard | 1.050.000 / 128.000 | 1,00 / 5,00 | 2,00 / 7,50 |
| GPT-5.4 nano Standard, fora da lista permitida | 400.000 / 128.000 | 0,20 / 1,25 | Mesma tarifa de referência |

Acima de 272 mil tokens de entrada Luna e Terra aplicam tarifa longa à requisição inteira. Busca custa USD 0,01 por chamada, mais tokens. Escrita de cache padrão de 30 minutos custa 1,25 vez a entrada nos modelos aplicáveis. Uma retenção de 12 h tem custo maior. As contas abaixo não habilitam esse modo, processamento regional, Fast ou outro nível. Sem assumir franquia ou saldo de API.

**Hipóteses de estresse, não garantias de fatura.** Simular a janela cheia como entrada, somar mais 800 tokens de saída e até duas chamadas de busca. O teto de saída inclui raciocínio. A janela não prova um limite agregado de entradas faturadas entre ações. A coluna com três perfis representa três lotes separados, um por ATLAS, MERCURY e TITAN. O leitor local compartilha uma única página.

| Cenário | Entrada considerada | Ações web | USD por lote de um perfil | USD para três perfis |
|---|---:|---:|---:|---:|
| Luna Standard, reserva atual | 1.050.000 | 2 | 0,230600 | 0,691800 |
| Luna Standard, escrita integral 30 min | 1.050.000 | 2 | 0,283100 | 0,849300 |
| Luna Standard, uma ação | 1.050.000 | 1 | 0,220600 | 0,661800 |
| Terra Standard, apenas comparação | 1.050.000 | 2 | 2,126000 | 6,378000 |
| Terra Standard, escrita integral 30 min | 1.050.000 | 2 | 2,651000 | 7,953000 |
| Luna Flex, sem escrita | 1.050.000 | 2 | 0,125300 | 0,375900 |
| Luna Flex, escrita integral 30 min | 1.050.000 | 2 | 0,151550 | 0,454650 |
| GPT-5.4 nano Standard | 400.000 | 2 | 0,101000 | 0,303000 |
| Texto curto Luna, hipotético e separado | 16.384 | 0 | 0,002039 | 0,006117 |
| Mesmo texto, escrita integral 30 min | 16.384 | 0 | 0,002448 | 0,007344 |
| Triagem implementada, custo de IA | 0 | 0 | 0 | 0 |

Reproduzir com `node tools/research-envelope.mjs`. O cálculo arredonda por chamada para cima em micros de USD. O modo Assistida existente conserva duas reservas, por perfil, de 16.384 entradas e 800 saídas a tarifa longa. Total de USD 0,007754 Luna e USD 0,077536 Terra, respectivamente USD 0,023262 e USD 0,232608 para três perfis. Nenhuma dessas chamadas foi feita. As sete outras funções não receberam acesso ao leitor.

**Bloqueio.** [Responses](https://developers.openai.com/api/reference/python/resources/responses/methods/create) limita ações de ferramentas processadas e tokens gerados. O [guia de busca](https://developers.openai.com/api/docs/guides/tools-web-search/) informa janela de 128 mil para busca e controles qualitativos de contexto. Não encontrei limite monetário vinculante por resposta nem garantia de que os tokens acumulados e todos os itens faturáveis caibam na conta acima. Reserva de USD 0,230600 preservada, superior ao teto diário padrão de USD 0,15. Cache pode elevar o custo além dessa reserva. Flex está em encerramento gradual e o nano citado está descontinuado para novas escolhas, com encerramento programado em 01/04/2027. Não mudar tier, modelo ou teto, reverificar antes de eventual uso. Nenhuma repetição automática ou fallback pago.

**Decisão para Eduardo.** Para conferir somente a marca, validar o custo marginal e a quota da Gubo, Workers e D1 e, se aceitáveis, autorizar separadamente uma única página de teste em futura janela QA. Para descobrir fornecedores de fora da marca, escolher uma fonte licenciada com custo máximo contratual, escopo de leitura, atribuição e retenção definidos, ou manter a descoberta externa suspensa. Uma integração futura deve receber apenas identificadores de fontes autorizadas, validar as linhas e as variantes primeiro e contar os tokens de toda a entrada antes de reservar uma eventual inferência sem ferramentas. Sem prova de limite e autorização, ficar na triagem local. Elevar o orçamento por si só não resolve a ausência de garantia.

## Agenda alternativa e critérios de aceite

- **Agenda editorial → Plano relativo ao lançamento.** Marcos de D−14 a D+7 permanecem sem data civil. D0 depende de autorização futura. O servidor não aceita data de lançamento ou lançamento via cliente.
- Seleção efêmera de ficha citada vigente, com lote, autor e validade. ORION, PIXEL e VISION oferecem preparação por regras e apontam lacunas. Sem vínculo por semelhança, preço ou nome. Aprovação de estrutura editorial não comprova licença da imagem, identidade física ou aprovação comercial. O briefing de produto continua nulo até haver fonte independente de aprovação e direitos por variante. Sem integração de renderização.
- Matriz de conceito, referência, imagem e vídeo. Eventos de conversão são contratos inertes, sem contagem, visitante, pixel, publicação ou SDK. Revogação e expiração retiram a referência vigente. Sem alteração dos 120 itens ou das quatro decisões conjuntas.
- Em checkout limpo Node 24, executar `npm ci --no-audit --no-fund`, `node tools/research-envelope.mjs` e `WRANGLER_SEND_METRICS=false STUDY='' npm run check`. Aceitar somente com controles de origem, sessão, permissão, pausa, quota, replay, tempo, tamanho, deduplicação, dados ausentes e teste HTTP/D1 interceptado sem escrita comercial. Não usar segredo ou conta. No navegador do runner público, verificar confirmação, duplo clique, ocultação, agenda, expiração e ausência de overflow em 390/1440. Esses ensaios não homologam o catálogo remoto.
- **Reversão.** Sem migração. Em uma instalação futura autorizada, reverter conjuntamente Worker e assets à última versão homologada com MIME por arquivo. Não apagar contadores, tarefas, ledger, fichas ou histórico. Sem autorização de tráfego ou deploy nesta entrega.
