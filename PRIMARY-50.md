# Fase 1 · Descoberta e autorização de fontes

Base `07b8b6bbedf001e1c10e85f4db8b4d759f8136f6`. Revisão de 30/12/2026. **Mapa oficial vazio. Nenhum site autorizado para a leitura primária. NO-GO comercial.**

## Decisões registradas

- **DropDrop bloqueada**, inclusive subdomínios e tentativas de cadastrar uma exceção. Segundo a revisão documental do Dot às 15h17 BRT, os [termos, cláusulas 04 e 10](https://dropdrop.com.br/termo) indicam contratação mensal com renovação e restrição de automação sem autorização. A [área de planos](https://hub.dropdrop.com.br/plans) exige pagamento prévio. Falta permissão para leitura automatizada gratuita. As referências registram a decisão de conformidade do operador. Não foram consultadas pelo Worker ou por esta revisão e não são prova de produto. O veto ocorre antes da reserva e de qualquer GET, inclusive robots.txt. Um clique, uma flag ou um SKU não o revogam.
- O lote nacionais-pod já consumido conserva recibo, crédito, data, posição, URL saneada e projeções. As outras três páginas têm sinais de lista ou artigo. A triagem as mantém como referências editoriais. Nenhuma das quatro entradas comprova fornecimento. A expiração oculta dados comerciais sem apagar o histórico.
- **Gubo comercial bloqueada** conforme o operador às 15h15 BRT. Produção inativa, checklist 1/6, recarga automática desligada e integração nativa Shopify incompleta. Faltam o ciclo obrigatório de sandbox, saldo positivo, fiscal e código do titular. Nenhuma dessas ações pertence a este PR. Não usar sandbox como fornecedor real, não pedir saldo, abrir pedido, simular ativação ou usar credenciais de teste em produção.

## Próximo lote, sem leitura de sites

1. O Dot pode usar a versão 49 existente, sob autorização específica, antes de promover este código. Os textos de consulta e a classificação refinados só valem após uma promoção futura. Priorizar ATLAS em `nacionais-tech` e depois MERCURY em `produtos-mesa` se disponíveis. A segunda consulta exige confirmação própria. A categoria é compartilhada, sem presumir que fornecedor, produto ou variante coincidem.
2. Manter leitura primária e Gubo desligadas. O [contrato Basic](SOURCING-49.md) continua valendo. Não reabrir nacionais-pod, alterar recibos ou quotas. Apenas temas disponíveis na projeção atual, uma confirmação por Basic, sem agendamento ou busca de substituição. A interface apresenta a consulta antes da confirmação. Nenhuma consulta foi feita nesta revisão.
3. O servidor conserva a ordem original do índice e acrescenta triagem local por URL saneada e sinais fechados. O painel exibe primeiro os indícios de API e catálogo, mantendo posição, origem e data. A menção de API pode ser de terceiro. Não é prova de acesso, custo ou caráter oficial. A heurística pode omitir páginas relevantes. Não seguir links nem inferir permissões de ausência de proibição.
4. Reunir em uma revisão por lote somente origens com documentação do titular da fonte, cobertura de SKU/variante, método, direito de retenção e custo zero verificáveis. Priorizar API oficial com contrato estruturado. Se nenhuma passar, conservar N/D e continuar o próximo tema autorizado. Não abrir um PR por página.

## Política de acesso e limites

- `src/agents/primary-registry.ts` é o inventário estático revisável em conjunto. Não existe cadastro por UI, agente, chave, D1 ou URL livre. `primary-policy.ts` exige identificador único, origem HTTPS canônica, entidade, caminho exato, GET, tópicos, autorização expressa de leitura automatizada, custo zero, referência documental HTTPS da mesma origem e revisão UTC com expiração em até 30 dias. O código verifica estrutura e validade, a auditoria humana deve verificar o teor da permissão. A origem do documento e a entidade ficam fora dos dados de SKU.
- O contrato HTML admite somente raiz, /catalogo, /produtos ou /atacado exatos, sem redirecionamento, parâmetros, cookies ou credenciais. A permissão precisa cobrir o documento e robots.txt. Uma API com autenticação ou esquema próprio requer adaptador específico e testes de escopo. Nunca direcionar o leitor HTML a uma API nem transformar o mapa em proxy.
- Um futuro lote aprovado deve coincidir com uma observação ATLAS ou MERCURY vigente. A autorização não prolonga a janela de 24 h, o mês UTC ou o prazo do próprio documento. A primeira rota permitida pela posição original é a única selecionável por recibo. Remover ou vencer a regra impede nova leitura e reprojeção. A reserva anterior permanece.
- O template e o verificador de release exigem `PROD_PRIMARY_READ_ENABLED="false"`. Mesmo com gate ligado e confirmação do titular, o inventário atual impede reserva e rede. Permanecem Access do titular, Admin, origem, nível 2, pausa, agenda desligada, operadores ativos, pin oficial D1 e exclusão de gates simultâneos de Gubo e Tavily. Nenhum botão de verificação aparece sem uma correspondência.
- Para um futuro contrato permitido, o POST `primaryRead` vincula confirmação, UUID, recibo, posição e identificador da regra. O servidor relê o lote. Um INSERT condicional em `records` reserva por recibo. O hash vincula registro de origem e regra. Até dois GETs em dez segundos, robots.txt de até 512 KiB, HTML até 1 MiB. Qualquer Disallow não vazio bloqueia caminhos não raiz. Diretivas desconhecidas, restrições, falhas, pausas e resposta incerta nunca autorizam nova tentativa. Sem execução de scripts, resolução de URLs do documento, conteúdo bruto persistido ou envio ao modelo.
- O parser isolado limita a saída a menções fechadas, identidade declarada, CNPJ textual com dígitos verificadores e no máximo uma oferta JSON-LD coerente em BRL. Nenhum desses dados prova cadastro ativo, vínculo de variante, disponibilidade efetiva ou aquisição. SENTINEL mantém sem_prova. NEXUS não promove finalistas.

## Fluxo comercial e provas de saída

| Item | Responsável e próximo passo | Bloqueio para avançar |
|---|---|---|
| 1.1 | TITAN preserva a trilha separada Gubo de conexão e catálogo | Aguardar ativação legítima e confirmação de custo zero, chave live exclusiva catalogo:ler. Sem pedido, pagamento ou carteira |
| 1.2 | ATLAS reúne domínios e documentação de fabricantes nacionais | Fonte primária datada, autorização e entidade verificadas |
| 1.3 | ATLAS e MERCURY confrontam catálogo e demanda | Métrica independente por variante e janela. Ranking de busca, menção e publicidade não contam como venda |
| 1.4 | MERCURY exige SKU, variante e saldo ou capacidade de produção | Fonte comercial vigente, origem e validade. Quantidade ausente permanece N/D |
| 1.5 | APOLLO vincula aquisição à mesma variante | Cotação unitária, moeda, quantidade, encargos e validade. Preço indexado não substitui cotação |
| 1.6 | TITAN exige despacho nacional, CEP autorizado, serviço, custo e SLA | API de cotação permitida e vínculo com a variante. Frete da vitrine não serve |
| 1.7 | IRIS confere troca e devolução | Política vigente, exceções, custo e responsável pela reversa |
| 1.8 | APOLLO compara custo entregue, taxas, tributos, devoluções e margem. NEXUS revisa a ficha | Bloquear shortlist e finalista com lacuna, contradição ou expiração. Sem seleção definitiva antes de validação de qualidade |
| 1.9 | MERCURY compara página completa do catálogo comercial com retrato D1 da Shopify | SKU padrão igual ao vinculado, DRAFT único, item rastreado e política DENY. Sem inferir aliases ou escrever na loja |
| 1.10 | SENTINEL confere frescor e identidade em leitura | Catálogo até cinco minutos, retrato até quinze. Zero Shopify não é saldo do fornecedor. Automação contínua, eventos e responsável único de fulfillment ainda pendentes |

Em 1.11, somente após justificativa dos agentes e autorização de Eduardo, poderá haver decisão de amostra. Nenhuma solicitação neste incremento.

## Verificação e reversão

Node 24, Python 3.11+ e checkout limpo. Executar `npm ci --no-audit --no-fund`, `WRANGLER_SEND_METRICS=false STUDY='' npm run check` e `python3 -B test/official-release.py`. Para o recorte usar `node --experimental-strip-types --test test/primary.test.ts test/sourcing.test.ts test/official-http.mjs` depois do build. O CI público cobre Chrome 390/1440.

O teste de bloqueio usa o bundle oficial com o gate deliberadamente ligado no laboratório. As leituras positivas usam exclusivamente substituição do mapa no carregador de testes e transporte interceptado, sem permissões sintéticas na aplicação. Nenhuma alteração no D1 oficial ou nas credenciais. O esquema permanece com 37 tabelas. Não reaplicar migrações. No rollback, pausar, desligar os gates e voltar ao bundle e manifesto **49**, jamais ao commit intermediário de 50 que continha a rota fixa. Preservar recibos, reservas, Access e MIME corretos por arquivo (text/html, text/css, application/javascript).

Referências técnicas do parser · [Receita Federal](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj/) · [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html) · [Cloudflare HTMLRewriter](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/).
