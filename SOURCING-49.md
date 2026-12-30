# Pesquisa oficial · lote Basic 49

Base `6bf6b688aa3903bb28f09197b6b86baca00a7e44`. Revisão de código, sem publicação, migração, nova chave, consulta de produto ou consumo de provedor nesta etapa. A versão 48 está publicada segundo o operador. Não repetir o procedimento de migração inicial de RELEASE-48.md para esta atualização.

## O que sabemos

O operador confirmou um Basic em 30/12/2026 às 13h23 BRT com recibo e consumo de um crédito. O piloto registrou INVALIDO após receber a medição. O texto não foi retido. O campo que motivou a recusa permanece desconhecido. O índice não gerou observação comercial utilizável.

O registro `production/research/tavily/basic-v1` permanece somente leitura em produção. O endpoint oficial recusa tavilyBasic inclusive quando o registro falta. Se o recibo original estiver ausente, inválido, pendente ou incompatível, o novo fluxo também não inicia. O relatório do piloto permanece visível. Não apagar, alterar, reutilizar o UUID, copiar o D1 do QA ou restaurar sobre a reserva. O laboratório de QA continua isolado.

## Contrato e diagnóstico

Referências primárias lidas em 30/12/2026 · [Search](https://docs.tavily.com/documentation/api-reference/endpoint/search) · [especificação publicada](https://docs.tavily.com/documentation/api-reference/endpoint/search.md) · [créditos](https://docs.tavily.com/documentation/api-credits) · [reinício de créditos](https://help.tavily.com/articles/6846808029-understanding-api-credits-reset).

- Somente POST https://api.tavily.com/search. A consulta sai do mapa fechado de 13 temas do servidor. Nunca recebe texto livre, URL ou parâmetros do cliente. General, Brasil, Basic, dez resultados no máximo, auto_parameters=false, include_usage=true, sem resposta gerada, imagens ou conteúdo bruto. Sem redirecionamento, repetição, fallback, segunda página ou IA paga. O filtro de .com.br é local. O operador de consulta site: da versão anterior não é enviado pelos novos lotes.
- A especificação apresenta auto_parameters como objeto condicional. Validar cada campo informado permite ausência, null, objeto vazio ou subconjunto compatível de topic general, country brazil e search_depth basic. Nunca aceitar profundidade diferente, campos inesperados ou coerção booleana. O formato de pedido não é o de resposta. A consulta devolvida precisa ser idêntica. Nenhum ajuste de caixa, pontuação ou idioma.
- A documentação também lista answer entre campos obrigatórios, mas descreve sua presença como condicional. Apenas ausência, null e string vazia significam sem resposta no recorte local. response_time não intervém em cobrança. Aceita número não negativo ou decimal textual limitado conforme o exemplo da especificação. Nenhuma coerção em usage.credits. Campos informativos não usados nunca viram fatos.
- Somente HTTP 200 com JSON UTF-8 até 64 KiB, 8 segundos, sem nomes de propriedades duplicados. Recibo UUID e consumo inteiro exatamente 1 são conferidos antes da análise dos resultados. Uma resposta com recibo válido e conteúdo inválido continua debitada. Campos desconhecidos não são copiados para a base. Não armazenar corpo, título, snippet, cabeçalhos, texto de erro, query pessoal, URL rejeitada ou segredo.

| Código fechado | Decisão |
|---|---|
| TRANSPORT, TIMEOUT, REDIRECT, HTTP, HTTP_401, HTTP_403, HTTP_429, HTTP_432, MIME, SIZE, JSON | Reserva retida. Se o transporte interromper um redirect antes de entregar a resposta, a categoria pode ser TRANSPORT. |
| RECEIPT, CREDITS, CREDIT_MISMATCH, RECEIPT_REPLAY | Conciliação necessária. Uma medição divergente é exibida separadamente. Não inferir consumo zero. |
| ERROR_ENVELOPE, QUERY, ANSWER, AUTO_TYPE, AUTO_DEPTH, AUTO_FIELDS, IMAGES, RESPONSE_TIME | Dados globais incompatíveis. Nenhuma observação aceita. |
| RESULTS, COUNT, ROW, ROW_URL, ROW_CONTENT, ROW_META, RAW_CONTENT | Lista ou estrutura divergente. Rejeitar o lote sem aproveitar linhas. |
| PENDING, GUARD | Reserva em aberto ou interrupção. Preservar o recibo se recebido. Conferir pausa, sessão, nível e perfis. |
| EMPTY, FILTERED, OK | Lista vazia, nenhuma página elegível ou índice com observações. Contadores URL, PRIVACY, CONTENT e DUPLICATE medem descartes após validar a estrutura. Nenhum desses estados representa homologação. |

## Reserva e reconciliação

Um registro por intenção em `records`, sob `production/research/tavily/v2/`. Nenhuma tabela adicional. A API valida titular Access oficial, sessão Admin, origem, nível 2, agenda OFF, pausa desativada, D1 vinculado à produção, sete perfis habilitados, mês UTC, versão do livro e total observado. A confirmação inclui tema e UUID da intenção. Cada tema pode ser tentado uma vez por mês, mesmo após erro ou resultado vazio.

O INSERT condicional verifica no mesmo comando revisão global, recibo legado inalterado, controles e limite. Cada operação ocupa pelo menos um crédito antes da rede. Uma nova chave não reinicia o livro. A finalização compara o valor exato da reserva e revalida os controles antes de publicar observações. Falha de gravação deixa a reserva. Em caso de pausa durante a consulta, descartar evidências e conservar a medição possível. Releituras do painel não executam busca.

Limite de 30 por mês UTC da chave dedicada. O piloto conta no seu mês mesmo com INVALIDO. Em dezembro, com uso inicial informado de 1/30, restam no máximo 29 créditos aritméticos e 13 temas disponíveis nesta versão. A aplicação não consulta o faturamento. Conferir uso da chave e da conta antes de cada confirmação. Não prosseguir com múltiplos consumidores ou discrepância. A janela precisa de conferência no mesmo mês, sem consulta junto à virada. A consulta não recomeça sozinha no mês novo. O histórico tem limite defensivo de 360 tentativas antes de exigir revisão de capacidade, sem descarte automático.

Se o estado for CONCILIAR, repausar e desligar o novo gate. Confrontar data UTC, uso reportado, reserva, recibo e totais do painel da chave e da conta com os registros privados do titular. Não repetir. Tentativas com medição ambígua ou divergente bloqueiam novos lotes inclusive no mês seguinte. A conciliação automática só reconhece recibo novo e usage.credits=1. Nenhuma rota corrige manualmente consumo, altera recibo ou devolve créditos. Resolução de divergência exige evidência independente e correção específica auditada. O total confirmado pode ficar N/D, o comprometido é conservado.

## Origem e decisões

A posição original, instante de recuperação, recibo, tema e página HTTPS saneada ligam os sete pareceres à mesma observação. A data é de coleta, não de publicação. Apenas domínio comercial .com.br com www opcional e caminho em vocabulário comercial limitado. Sem query ou fragmento. Caminho desconhecido, pessoal ou codificado é descartado, sem substituição pela raiz. Não visitar, incorporar ou tornar clicável uma URL do índice. Duplicata de página no lote conta uma vez. Um host pode ter várias páginas. Não contar páginas como fornecedores ou produtos distintos.

ATLAS registra sinais do índice. MERCURY só exibe SKU literal inequívoco também presente como segmento exato da página e preço apenas no par textual estrito SKU e valor BRL em centavos. Outras formas ficam N/D. TITAN registra menções de produção, estoque, envio e prazo. IRIS sinaliza menção a troca. SENTINEL mantém sem_prova. APOLLO não usa o preço indexado como aquisição, custo entregue ou margem. NEXUS aponta a verificação primária necessária, sem aprovar, criar ou publicar produto. O recorte restrito pode rejeitar anúncios legítimos. As observações deixam a análise em 24 horas ou ao desabilitar um leitor. O painel mostra lotes do mês UTC e preserva os recibos anteriores no D1.

## Roteiro do Dot após auditoria

1. Validar o SHA do PR, CI, diff e compatibilidade com as 37 tabelas oficiais. Usar o Worker dropai, entrada src/official.ts e D1 oficial já migrado. Comparar privadamente inventário e versão anterior, incluindo recibo v1 e marcador do banco. Preservar Access e todos os secrets. Nenhuma cópia do QA. Não executar novamente SQL da publicação 48.
2. Na futura publicação auditada preservar todos os gates OFF, exceto autenticação, fila pausada, nível 1 e agenda OFF. O novo binding PROD_TAVILY_BATCH_ENABLED é false no template e ausente também bloqueia. PROD_TAVILY_ENABLED permanece false. Sem alterações nas rotas de compra, Gubo, Shopify, webhooks, OpenAI ou cron. Validar o domínio, Admin, histórico do piloto e painel em modo bloqueado antes de qualquer nova autorização.
3. Somente após autorização para o lote, conferir Researcher gratuito, PAYG OFF, sem cartão/recarga, quota disponível e uso da chave exclusiva igual ao comprometido. Preservar PROD_TAVILY_API_KEY e PROD_TAVILY_KEY_CAP=30. Atualizar a atestação PROD_TAVILY_ACCOUNT_ATTESTATION=RESEARCHER_PAYG_OFF_NO_CARD_FREE_CREDIT e PROD_TAVILY_RESEARCHER_CHECKED_AT em YYYY-MM-DDTHH:mm:ssZ com hora real da conferência, validade 30 minutos. Usar exclusivamente PROD_TAVILY_BATCH_ENABLED=true. Nenhuma nova chave necessária.
4. Nível 2 em Configurações, retomar pesquisa manual, Central de agentes, escolher um tema, conferir consulta e consumo, confirmar uma vez. Anotar somente status, razão fechada e contagens no relatório externo. Repausar, restaurar nível 1, desligar gate, conciliar uso. Não encadear temas ou tentar novamente como parte desta autorização.
5. Reversão de código com Access restrito e conectores OFF. Preservar todo o D1 incluindo v1 e v2. A versão 48 não conhece o livro novo, por isso manter o piloto desligado e nunca utilizá-la para repetir consultas.

Verificação local com Node 24 e `WRANGLER_SEND_METRICS=false STUDY='' npm run check`. Casos dirigidos em test/sourcing.test.ts, test/official-http.mjs, test/official.test.ts e test/variant-ui.test.ts. Fixtures efêmeras em transporte interceptado e D1 descartável, sem dados do piloto real e sem busca comercial pelo Work.
