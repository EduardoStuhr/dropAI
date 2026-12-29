# 11 · Mesa e tech, pesquisa e conciliação

**NO-GO para vendas e produção.** Base [#23](https://github.com/EduardoStuhr/dropAI/pull/23) em `ccde0b11f5a9faa5d9f26fc0dbba20c9ce16c6df`. A publicação do #23 em QA foi informada por Dot. Este trabalho não acessou a loja, o D1 remoto ou os provedores comerciais. Nenhuma despesa adicional. Sem alteração de credenciais, escopos, orçamento ou agendamentos.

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

Informar data e hora de Brasília e preço anunciado por uma peça em BRL, sem frete, no máximo uma referência por marketplace. A conferência deve comparar a mesma variante, quantidade e condição de pagamento. Aceitam-se somente endereços HTTPS canônicos sem parâmetros ou rastreamento, em Mercado Livre Brasil, Amazon Brasil ou Shopee Brasil. Os formatos completos estão no [validador](src/desk/registry.ts). A aplicação guarda a URL como texto e nunca a solicita. Não há consulta de saldo ou API de marketplace. Sem equivalência verificável, rejeitar ou corrigir as referências.

O registro público é transcrito pelo titular. A revisão atesta sua conferência manual, sem verificação independente da página. A validade termina 168 horas após a observação mais antiga. Uma observação não gera diferença de preço. Duas ou três permitem comparar os extremos em centavos. Preço anunciado não comprova demanda, venda, preço próprio, aquisição, tributos, logística, margem ou CAC. Sem promoção automática à matriz comercial nem ao parecer de prontidão.

### 2. Titular · foco dos agentes

Ao aceitar a conferência, o compartilhamento separado começa desmarcado. O último SKU explicitamente compartilhado é o único foco. Alterar as fontes exige nova revisão e novo vínculo. Retirar ou reprovar o foco encerra o uso sem voltar automaticamente ao anterior. Em **Central de agentes → Assistida**, a ferramenta de comparação usa `bench:mesa`. A revisão do SKU não dispara o motor. Cada execução preserva as exigências de autorização e orçamento. Não autorizar consumo como parte da homologação deste PR.

- ATLAS separa observações e demanda. MERCURY aponta a falta de validação de equivalência física. TITAN distingue varejo de disponibilidade e entrega. APOLLO identifica custos faltantes.
- O modelo receberia somente marketplace, valores, datas, diferença e metadados da revisão. SKU, URLs, títulos, IDs da loja e comprovante ficam fora da projeção. O objetivo digitado pelo operador também deve ser impessoal e sem referências privadas.
- A resposta é limitada a comparação qualitativa e lacuna com veredito sem_prova. As 34 rotas unitárias anteriores permanecem entre as 38 atuais. Há 138 composições válidas. No plano conjunto de mesa, APOLLO aguarda os outros três. Se a referência mudar ou expirar, preparar nova tarefa após revisão. Resultados e gastos já registrados permanecem históricos.

### 3. Dot · rascunho privado

1. No Admin autorizado, conferir criação manual em **Rascunho**, produto e variante corretos, SKU exato e sem publicação. Não inventar preço de venda ou estoque. Conservar o comprovante do Admin fora dos logs.
2. Aguardar leitura Shopify permitida e concluída do catálogo. Este módulo não inicia a leitura. O retrato deve ser o último, completo, com menos de 24 horas e até 2.000 variantes. Lote aberto ou falho bloqueia a vinculação.
3. Registrar o número do produto e o horário de criação com a declaração de conferência do comprovante. A aplicação exige status DRAFT, identificadores Shopify tipados, atualização do produto compatível com esse horário e apenas uma variante com SKU exato. O horário é atestado pelo titular, pois a leitura existente expõe updatedAt e não createdAt. Não há upload de documento, verificação independente de autoria ou acesso ao Admin.
4. A nova tabela só grava os identificadores após as verificações. Em cada leitura, a vitrine revalida o vínculo com o retrato ativo. O titular pode desvincular sem tocar na loja. O retrato é pontual. Mudanças externas não aparecem antes de nova leitura. Usar atualização local para ver mudanças concorrentes.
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

Typecheck e build locais aprovados. 201 unitários e contratos mais 36 integrações, 237 PASS, 1 SKIP privado, 0 FAIL. Restauração descartável de 33 tabelas selecionadas, inclusive sku_journal preenchida por fixture. Chromium 158 em 390 e 1440 px com interceptação local. Pesquisa, conferência, vínculo, ficha, retirada e regressões passaram. O navegador é separado do workflow público. Não comprovam operação comercial em QA.

A [0016](migrations/0016.sql) adiciona somente sku_journal vazia. Até 50 SKUs, 900 eventos regulares e capacidade total de 1.000, com espaço reservado para retiradas. UUID idempotente, versão esperada e guarda contra gravação concorrente. GET e POST privados exigem QA com titular Access e Admin, limites de 60 e 20 por minuto respectivamente. POST exige origem da aplicação e JSON. Em pausa somente rejeição, desvinculação e revogação permanecem possíveis.

Após autorização de QA, Dot verifica o SHA efetivo, D1 distinto e backup restaurável antes de aplicar 0016 sobre 0015. Manter pausa, cron e integrações externas desligadas. Worker e assets do mesmo SHA, com text/html, application/javascript e text/css por arquivo no multipart. Sem executar sonda ou IA para conferir a vitrine vazia. Para reverter, pausar e restaurar Worker e assets do #23 verificado, preservar diário, cofre, ledger e ponteiros. Não executar DROP. Manter tarefas bench pendentes bloqueadas e reconciliar as revisões antes de retomar. Nenhuma ação remota de instalação ou reversão nesta entrega.
