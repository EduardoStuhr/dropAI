# 11.1 · Mesa e tech, pesquisa e conciliação

**NO-GO para vendas e produção.** Base [#24](https://github.com/EduardoStuhr/dropAI/pull/24) em `9f1e582c65e01dcbef80c7680187d0561a1f2b04`. Dot informou dois DRAFT no retrato de QA. A prova de rascunho é independente da identificação do fornecedor. Este trabalho não acessou a loja, o D1 remoto ou os provedores comerciais. Nenhuma despesa adicional. Sem alteração de credenciais, escopos, orçamento ou agendamentos.

## Aceite e uso privado após revisão

| Entrega | Comprovação | Limite atual |
|---|---|---|
| Registro de candidatos | API local com Access sintético, Admin, mesma origem, controle de versões e revisão | Sem pesquisa automática ou produto escolhido nesta execução |
| Análise | Quatro perfis com duas rodadas interceptadas e DAG validado | Sem IA real, margem ou aprovação de SKU |
| Loja | Vitrine responsiva, navegação, ficha e brief com DRAFT de teste | Prévia interna do dropAI. Nenhuma instalação de tema, mídia renderizada ou publicação Shopify |
| Estoque | Contrato de quantidade, correlação por SKU e janela testados offline | Sem sincronização nova, reserva real, prova de saldo ou frete |
| CJ | Contrato local para observar o fluxo do aplicativo oficial | C4 pendente. Nenhuma consulta, repetição, autenticação, sandbox remoto ou alteração da sonda agendada |
| Recebimento e entrega | Testes de captura, aprovação, conciliação, rastreio e devolução com eventos sintéticos | Plano, gateway, taxas, repasse, dados protegidos e operação do app ainda sem homologação |

### 1. Titular e Dot · pesquisa

Em **Mesa e tech → Pesquisa por SKU**, registrar o código exato de uma variante. Aceita letras e números com hífen ou sublinhado, de 3 a 40 caracteres, exigindo pelo menos uma letra e um número. Dados pessoais, credenciais e códigos de pedido não pertencem ao registro. Manter a mesma grafia ao revisar. O SKU é a chave local permanente para um futuro vínculo de fornecedor. Um SKU igual em outro sistema não estabelece equivalência. Vínculo com fornecedor, VID, estoque e frete continuam ausentes.

Em **Origem e método**, escolha a categoria antes de preencher o preço. Use até três fontes distintas, uma por marketplace. Registre a hora da observação em Brasília, separada da criação do DRAFT e da leitura do catálogo. Use apenas a URL canônica HTTPS, sem parâmetros, fragmento ou rastreamento. O [servidor](src/desk/registry.ts) valida os formatos e nunca acessa os endereços. A transcrição manual vence 168 horas após a observação mais antiga.

| Seleção | Quando usar | Tratamento |
|---|---|---|
| CJ · anúncio público em USD | Página em cjdropshipping.com ou eur.cjdropshipping.com, caminho /product/slug-p- seguido de 19 dígitos e .html | Valor unitário anunciado em USD. Identidade da variante sem validação pela API |
| Varejo · página análoga | Outro item observado diretamente em Magalu, Mercado Livre, Amazon Brasil ou Shopee | BRL por peça, sem equivalência confirmada |
| Varejo · índice de busca | Página de destino sem conferência direta | Valor indexado opcional em BRL, restrito ao diário privado. Sem quantidade, comparação numérica ou prova de venda |
| Varejo · página para conferir equivalência | Duas ou três páginas diretas do mesmo item | Somente com atestado adicional do titular sobre variante, unidade e condições de pagamento. Diferença em centavos de BRL entre extremos dessas páginas |

**Fluxo para Dot.** No suporte, registre o anúncio CJ e use **Adicionar fonte** para a página análoga Magalu. No kit, use o anúncio CJ Europa e o índice do Mercado Livre. Salve cada SKU separadamente. Confira a transcrição, o método e a data, depois escolha **Registrar revisão da observação**. Nenhum desses pares exige ou permite confirmar equivalência. Não inferir preço de aquisição, saldo, peso, frete, custo entregue, demanda, margem ou aprovação. O zero padrão da Shopify não é um preço de venda. Não há conversão cambial nem promoção à matriz comercial.

O POST de revisão continua usando `approve`, com `checked:true`, `comparable:false` nesses casos e `share` explícito. A opção de diferença só aparece com duas ou mais páginas marcadas para conferência. O servidor rejeita uma tentativa de forçar a diferença sobre analogia ou índice. O diário 0016 aceita eventos antigos, conserva os vínculos e informa método ausente. Seus preços não alimentam a diferença nem os agentes. Para corrigir o método, use **Revisar fontes** e faça a nova conferência.

### 2. Titular · foco dos agentes

O compartilhamento começa desmarcado e é independente do vínculo. Se autorizado, marque a opção durante a revisão e prepare a análise de um SKU antes de trocar o foco. O último SKU explicitamente compartilhado é o único foco. Alterar as fontes exige nova revisão e novo vínculo. Retirar ou reprovar o foco encerra o uso sem voltar automaticamente ao anterior. Em **Central de agentes → Assistida**, a ferramenta de comparação usa `bench:mesa`. A revisão do SKU não dispara o motor. Cada execução preserva as exigências de autorização e orçamento. Não autorizar consumo como parte da homologação deste PR.

- ATLAS separa observações e demanda. MERCURY aponta a falta de validação de equivalência física. TITAN distingue varejo de disponibilidade e entrega. APOLLO identifica custos faltantes.
- O modelo recebe tipo de fonte, marketplace, método, data, moeda, valor anunciado na página e estado da equivalência. A diferença só existe para páginas conferidas. Preço de índice e preço legado sem método ficam nulos. SKU, URLs, títulos, IDs da loja e comprovante ficam fora da projeção. O objetivo digitado pelo operador também deve ser impessoal e sem referências privadas.
- A resposta é limitada a comparação qualitativa e lacuna com veredito sem_prova. As 34 rotas unitárias anteriores permanecem entre as 38 atuais. Há 138 composições válidas. No plano conjunto de mesa, APOLLO aguarda os outros três. Se a referência mudar ou expirar, preparar nova tarefa após revisão. Resultados e gastos já registrados permanecem históricos.

### 3. Dot · rascunho privado

1. No Admin autorizado, conferir criação manual em **Rascunho**, produto e variante corretos, SKU exato e sem publicação. Não inventar preço de venda ou estoque. Conservar o comprovante do Admin fora dos logs.
2. Aguardar leitura Shopify permitida e concluída do catálogo. Este módulo não inicia a leitura. O retrato deve ser o último, completo, com menos de 24 horas e até 2.000 variantes. Lote aberto ou falho bloqueia a vinculação.
3. Registrar o número do produto e o horário de criação com a declaração de conferência do comprovante. A aplicação exige status DRAFT, identificadores Shopify tipados, atualização do produto compatível com esse horário e apenas uma variante com SKU exato. O horário é atestado pelo titular, pois a leitura existente expõe updatedAt e não createdAt. Não há upload de documento, verificação independente de autoria ou acesso ao Admin.
4. O diário só grava os identificadores após as verificações. Em cada leitura, a vitrine revalida o vínculo com o retrato ativo. O titular pode desvincular sem tocar na loja. O retrato é pontual. Mudanças externas não aparecem antes de nova leitura. Usar atualização local para ver mudanças concorrentes.
5. A prévia inicia vazia. A composição SVG é abstrata, de autoria local. A ficha privada usa o título e o SKU conferidos. O brief de imagem e o roteiro de 15 segundos exigem a amostra correspondente e licença de uso. Não há imagem de produto sintética, avaliação, promessa, prazo, preço de venda ou botão de compra.

## Integração de operações · somente laboratório

[Observador](src/operations/reconciliation.ts) e [testes](test/reconciliation.test.ts). Não incluído no Worker. Sem cliente de rede, rota pública ou comando de criação. POST, sandbox remoto, escrita e ambiente real permanecem desligados. A arquitetura proposta deixa o aplicativo oficial CJ como único responsável por fulfillment. Instalação, configuração e autoridade efetiva desse aplicativo ainda precisam ser verificadas. DropAI apenas observaria e reconciliaria eventos autorizados.

- O ensaio usa envelopes normalizados de teste com isSandbox inteiro igual a 1. Verifica HMAC-SHA256 em base64 sobre os bytes originais antes do parse, com segredo aleatório temporário. Não corresponde ao corpo real de um pedido Shopify nem supõe que a CJ use o mesmo esquema de assinatura. Nenhum webhook registrado.
- Somente códigos LAB, um item por pedido, BRL em centavos, sequência consecutiva e tempo monotônico. Repetição exata é inócua. Mesmo evento divergente, mesma referência CJ para dois pedidos, moeda ou quantidade divergentes e dados extras falham. Até 1.024 eventos em memória. Não há proteção entre processos ou após reinício. Antes de qualquer ingresso real, exigir persistência atômica, correlação por loja e provedor, janela de entrega, reconciliação e proteção de dados.
- Captura não comprova repasse. Exigir risco liberado, identidade conferida, quantidade suficiente e cotação vigente com confirmação de cobertura postal. Não há CEP real no ensaio. Custo total observado = aquisição unitária × quantidade + frete + tributos + outros custos declarados. O observador exige reserva integral de capital, recebimento do pedido pelo aplicativo CJ e prova separada de aprovação antes de reconhecer pagamento.
- No fluxo documental CJ, pagamento simulado 300, preparação 400, despacho 500, conclusão 600 e encerramento 700. O contrato ainda exige conferência da referência de rastreio e prova de entrega. Retorno integral ou parcial financeiro requer recebimento e reembolso confirmado dentro da captura. Repasse líquido = captura − reembolso − taxas. Caixa após repasse = repasse líquido − pagamento ao fornecedor − logística reversa. Não é lucro. O recorte cobre uma devolução e um repasse final. Câmbio, disputas, vários repasses ou devoluções posteriores exigem contrato próprio.

## Dependências comerciais e documentação

Documentação pública consultada em 28/12/2026. Nenhum acesso à conta comercial.

- [Sandbox CJ](https://developers.cjdropshipping.com/en/api/start/sandbox.html) e [Shopping](https://developers.cjdropshipping.com/en/api/api2/api/shopping.html). Omitir isSandbox pode resultar em pedido normal. O sandbox oficial não debita saldo nem gera entrega real. O ensaio local não o acionou.
- [Status do produto](https://shopify.dev/docs/api/admin-graphql/latest/enums/ProductStatus), [verificação de webhooks](https://shopify.dev/docs/apps/build/webhooks/verify-deliveries) e [pedidos](https://shopify.dev/docs/api/admin-graphql/latest/queries/orders). Mantidos read_products, read_inventory e read_locations. read_orders e tratamento de dados protegidos continuam bloqueados.
- [Trial e checkout](https://help.shopify.com/en/manual/intro-to-shopify/pricing-plans/free-trial) e [países Shopify Payments](https://help.shopify.com/en/manual/payments/shopify-payments/supported-countries). O Brasil não consta na lista consultada. Dot informou dois dias restantes no trial, sem confirmação independente da conta. Titular decide sobre eventual plano e provedor compatível, taxas, prazo de repasse e capital de giro. Sem escolha ou contratação neste trabalho.

## Testes, instalação futura e reversão

Node 24, sem estudo privado. [Testes do registro](test/desk.test.ts), [HTTP](test/access-http.mjs), [restauração](test/integration.mjs), [UI](test/atelier-ui.py).

```sh
npm ci --no-audit --no-fund
WRANGLER_SEND_METRICS=false STUDY='' npm run check
export CHROMIUM=/caminho/para/chromium
python3 test/atelier-ui.py
python3 test/display.py
python3 test/sources-ui.py
python3 test/agents-ui.py
```

Typecheck e build locais aprovados. 207 unitários e contratos mais 36 integrações, 243 PASS, 1 SKIP privado, 0 FAIL. Restauração descartável de 33 tabelas selecionadas, inclusive sku_journal preenchida por fixture. Chromium 158 em 390 e 1440 px com interceptação local. O navegador percorreu CJ com varejo análogo em 1440 px e CJ com índice em 390 px, vínculo, ficha e retirada. Testes sintéticos exercitaram duas rodadas dos quatro perfis por método, revogação, recusa de equivalência indevida, URLs adulteradas, DRAFT com preço padrão e leitura do diário anterior. O navegador é separado do workflow público. Não comprovam operação comercial em QA.

A [0016](migrations/0016.sql) adiciona somente sku_journal vazia. Até 50 SKUs, 900 eventos regulares e capacidade total de 1.000, com espaço reservado para retiradas. UUID idempotente, versão esperada e guarda contra gravação concorrente. GET e POST privados exigem QA com titular Access e Admin, limites de 60 e 20 por minuto respectivamente. POST exige origem da aplicação e JSON. Em pausa somente rejeição, desvinculação e revogação permanecem possíveis.

Após autorização de QA, Dot verifica o SHA efetivo, D1 distinto e backup restaurável antes de aplicar 0016 sobre 0015, se ainda ausente. A 11.1 usa os corpos JSON da 0016 sem nova migração ou carga inicial. Manter pausa, cron e integrações externas desligadas. Worker e assets do mesmo SHA, com text/html, application/javascript e text/css por arquivo no multipart. Sem executar sonda ou IA para conferir a vitrine vazia. Após gravar os novos formatos, o leitor do #24 pode recusar o diário. Para reverter, pausar e restaurar Worker e assets do #23 verificado, preservar diário, cofre, ledger e ponteiros. Não executar DROP. Manter tarefas bench pendentes bloqueadas e reconciliar as revisões antes de retomar. Nenhuma ação remota de instalação ou reversão nesta entrega.

## 11.2 · Pesquisa privada de fornecedores nacionais

Proposta sobre o [PR #25](https://github.com/EduardoStuhr/dropAI/pull/25), HEAD `559e3bb1440019d3f6380f2ff3d9013e0d748819`. A preferência por fornecedores brasileiros amplia apenas o registro de evidências. Não equivale à seleção comercial, integração, habilitação de lojas, logística ou aceite fiscal. **NO-GO mantido.**

Em **Mesa e tech → Pesquisa por SKU**, escolha `Nacional · anúncio C7 Drop ou Droyp em BRL`. Registre a URL exata de produto na página pública e quando ela foi consultada. Allowlist estrita: `https://www.c7drop.com.br/produto/<slug>` (inclusive código numérico publicado) ou `https://droyp.com.br/produtos/<13 dígitos>`, sem query, credenciais, subdomínio alternativo ou redirecionamentos. Os caminhos foram conferidos em referências públicas [C7](https://www.c7drop.com.br/) e [Droyp](https://droyp.com.br/produtos); não são endpoints de API. A aplicação jamais acessa a URL. Um SKU local com duas fontes não comprova que ambas oferecem o mesmo item. CJ continua USD; referências de varejo seguem separadas e só geram diferença para páginas equivalentes conferidas. Nenhum registro real foi criado no ambiente de execução.

- Valor anunciado por peça, disponibilidade e unidades de catálogo: somente o que foi visto. Campo vazio é N/D, zero requer observação explícita. Quantidade divulgada não comprova estoque efetivo nem demanda. EAN/NCM exigem validação independente, inclusive se anúncios tiverem códigos.
- Para frete anunciado, consultar externamente **uma unidade e CEP público de referência**, não dados de destinatário. Informar UF e valor em BRL, prazo em dias úteis apenas se anunciado. CEP, endereço e dados de pedidos não são campos aceitos. Não se afirma cobertura de todo o estado, transportadora, nota fiscal emitida ou entrega real.
- Distinguir taxa por pedido unitário, embalagem, valor absoluto de emissão NF e emissor anunciado, mensalidade e percentual anunciado de emissão NF. Percentual sem base confirmada e mensalidade ficam fora dos cálculos; valor absoluto documentado de NF entra uma vez. A embalagem neutra anunciada não certifica o serviço. O custo entregue parcial exige preço do item e frete anunciado, somando apenas os valores explícitos de taxas/embalagem/NF por pedido. Tributos, taxas da venda, devolução, custos recorrentes e aquisição de clientes continuam por validar; nenhum total final, lucro ou margem projetada.
- Revisar o anúncio e compartilhar explicitamente com os quatro agentes já existentes (Assistida → bench → mesa); somente classe de fonte, valores anunciados, UF de referência, lacunas e subtotal parcial sanitizado. Sem URLs, produto/variante/IDs, CEP, texto livre ou PII. Retirada, expiração e troca de foco continuam a bloquear uso. Resposta permitida `sem_prova`, sem afirmar equivalência, entrega ou margem. Vínculo DRAFT privado é independente do fornecedor.
- Mesmo diário 0016, estrutura JSON aditiva; sem novas tabelas, seeds, endpoints, chaves, escopos, orçamento, rede, instalação ou operação comercial. Os leitores anteriores podem recusar linhas novas após gravação nacional: na reversão preservar o diário e utilizar o procedimento de rollback descrito acima, não apagar registros nem habilitar tarefas bench.

Testes extras incluem contrato do diário e aritmética independente, rejeição de domínios e dados extras, distinção de valores zero/ausentes e percentual, quatro perfis com chamadas interceptadas, DRAFT e revogação, HTTP protegido Access e navegador em 390/1440. Fixtures `LAB` fictícias, sem pedidos ou consultas.
