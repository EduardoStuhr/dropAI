# 06B • Validação comercial no QA privado

Base [#20](https://github.com/EduardoStuhr/dropAI/pull/20), commit 751c8c7857a7ebc01ef134ffe2b6b22b9faadd8a. Data de revisão documental 28/12/2026. Não houve consulta comercial, ativação ou aprovação. Nenhum produto elegível demonstrado. A seleção de temas no Radar continua uma indicação do titular.

## Matriz e leitura do parecer

O painel **Validação comercial** mostra o candidato mais recente de cada tema na janela do [registro](SOURCES.md). Cada linha identifica natureza, origem, ID, data e vencimento quando aplicáveis. Mostra também risco e próximo documento ou conferência. Não existe nota agregada. A ausência de evidência não recebe valor zero.

| Critério | O que a operação tem condições de ler | O que falta para uma conclusão |
|---|---|---|
| Fonte e data | Indicação do titular vigente, com revisão | Fonte primária para cada afirmação |
| Identidade | Referência C4 vinculada ao candidato cabos | Equivalência de variante, atributos e amostra conferida |
| Estoque | Total informado por área CN, inclusive zero explícito | Depósito compatível, disponibilidade e janela de serviço |
| Frete e serviço | Projeção CJ por país e peça | Cotação válida para o destino, serviço e prazo |
| Demanda | Sem série habilitada | Unidades vendidas ou métrica de demanda autorizada com janela e escopo |
| Preço comparável | Hipótese declarada pelo titular | Oferta primária da mesma variante e condição de entrega |
| Aquisição e câmbio | Preço de plataforma em USD e contexto BCB separado | Compra documentada, liquidação e encargos |
| Tributos, taxas, operação e devoluções | Sem fonte habilitada | Regime e classificação revistos, tarifas e custos reversos conciliados |
| Direitos e segurança | Sem liberação presumida | Autorização de uso, origem, conformidade e análise de risco do produto |
| Receita, margem e CAC | Sem coorte financeira conciliada | Mesma variante, Brasil, BRL, janela, regime de atribuição e documentos vigentes |

O [contrato financeiro](src/validation/finance.ts) exige nove linhas distintas liquidadas, revisadas e válidas, em totais da mesma janela fechada. A receita após descontos exclui abatimentos contabilizados nas outras linhas. A contribuição antes de marketing deduz mercadoria, transporte, tributos, taxas, devoluções e processamento uma vez cada. Margem em pontos-base é contribuição × 10.000 / receita. CAC em centavos é gasto atribuível / clientes novos atribuídos. Inteiros e divisão com meio afastado de zero. Denominador zero, falta, mistura de moeda, método, unidade, SKU, período ou mercado impedem ambos os resultados. Esse núcleo tem provas de contrato no laboratório. Não existe importador de liquidações nesta versão. A [matriz](src/validation/matrix.ts) recebe zero linhas conciliadas e mantém margem e CAC N/D. Subtotal CJ, câmbio BCB e calculadora não substituem os nove lançamentos.

## Registro e controle

- GET /api/eligibility apenas no QA com titular verificado via Access e sessão Admin. POST sob mesma origem e JSON, até 20 tentativas por minuto. O corpo fechado contém id UUID, candidate UUID, snapshot SHA-256, version e pares action/reason. review/gaps registra conferência, reject/risk, cost, identity ou market reprova e revoke/withdraw retira decisão anterior. Sem approve. Pausa admite só retirada. Replay exato responde sem novo efeito, versões concorrentes não se sobrepõem.
- [0012](migrations/0012.sql) acrescenta candidate_checks sem seed, com sequência por candidato, responsável funcional owner-access, data, IDs e versões das dependências, resumo e limite de validade. A interface mostra dez decisões recentes por candidato. O histórico completo permanece no banco. Mudança nas revisões do tema ou câmbio, revogação, cache expirado ou pai incompatível tornam a análise anterior sem vigência. O bloqueio conservador de uma reprovação persiste até retirada. Recarregar após decisões em outra aba. A consulta lê a versão atual, com verificação de concorrência também no INSERT. Não há decisão comercial positiva.
- NEXUS, ATLAS e MERCURY recebem lacunas de pesquisa. TITAN recebe as lacunas logísticas. APOLLO separa ausência de custos de estimativa. As rotas existentes revalidam os dados antes e depois da continuação. Sem texto histórico, indicação manual, motivos, IDs privados ou instrução de coleta na projeção. Reprovação bloqueia referências do candidato, inclusive associação de SKU. O retrato global Shopify permanece independente. Sem mudança de grants, DAG, orçamento, pesquisa paga ou agenda.

## Fontes potenciais, bloqueadas

- [Mercado Livre Trends](https://developers.mercadolivre.com.br/pt_br/publicacao-de-produtos/tendencias), [autorização](https://developers.mercadolivre.com.br/pt_br/realizacao-de-testes/autenticacao-e-autorizacao), [boas práticas](https://developers.mercadolivre.com.br/pt_br/gerenciar-ips-de-um-aplicativo/boas-praticas-para-usar-a-plataforma). GET autenticado com Bearer em /trends/MLB e opcionalmente categoria fixa. Lista semanal de até 50 tendências com keyword e url. Indicador relativo de buscas. Não deduzir vendas, preço, posição paga ou igualdade de SKU. Antes de implementar, validar autorização da aplicação, condições de armazenamento e exibição, cota e custo da conta, permitir apenas site e categorias explícitos, descartar URLs, deduplicar por semana e interromper em 401/403/429. Teto específico e tarifa N/D.
- [Google Trends API alfa](https://developers.google.com/search/apis/trends) e [anúncio oficial](https://developers.google.com/search/blog/2025/07/trends-api). Acesso restrito por seleção, janela móvel de cinco anos, interesse de pesquisa com escala consistente e agregações diárias, semanais, mensais ou anuais. Não assumir que há acesso, volume absoluto ou conversão comercial. Exigir admissão, documentação de autenticação e contrato aplicável, limites, licença, preço e autorização prévia. Custos e cota da conta N/D.
- Nenhuma conta, inscrição, credencial, captura de páginas ou rota de rede foi criada para essas fontes. Uma integração futura precisaria validar cobertura e comparabilidade, registrar método, geografia, data e período, estabelecer TTL e passar por revisão independente de qualquer homologação de demanda ou preço.

## Reprodução

Node 24, Python 3, npm ci --no-audit --no-fund e WRANGLER_SEND_METRICS=false STUDY='' npm run check. Testes novos em [eligibility.test.ts](test/eligibility.test.ts), [Access e HTTP](test/access-http.mjs) e [restore](test/integration.mjs). No commit 06B passaram 168 unitários e contratos e 36 integrações, com 1 SKIP privado. Restore de 28 tabelas em destino descartável. Sem rede comercial.
