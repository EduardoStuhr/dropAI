# 05B.11 • Operação com dados verificáveis

28/12/2026 · [base exata do PR #18](https://github.com/EduardoStuhr/dropAI/commit/2fcfd1a2d5174443bf01bae2b605ae42d6318e71) · revisão de código, sem publicação.

Um banco novo recebe os controles, os dez perfis e os limites técnicos. Começa sem registros comerciais. Nenhum estudo ou cenário é requisito de instalação. Não importar arquivos privados em QA. O estado de autenticação, o resultado de uma execução, a validade da fonte e a permissão para iniciar outra leitura são fatos independentes.

## Matriz de acesso e proveniência

|Área e entrada|O que aparece na operação|Isolamento e prova local|
|---|---|---|
|Painel, navegação e relatórios em src/main.tsx|Retrato da loja com fonte, horário de conclusão em Brasília, escopo e idade. Relatórios apontam o consumo separado das receitas.|Sem redirecionamento para estudos quando a base está vazia. Sem protótipos, marcas, campanhas, simulação ou rankings no bundle. test/display.py e test/real-only.test.ts|
|Mercado, radar, concorrentes, fornecedores, aprovações e financeiro|Pendências explícitas. Sem demanda, lucro, preços, frete ou aprovação comercial presumidos.|GET /api/data e /api/result, POST /api/decision e tarefas antigas por /api/run indisponíveis na operação. /api/state projeta apenas metadados de auditoria e nenhuma aprovação legada. test/access-http.mjs|
|Calculadora em src/economics.ts|Projeção manual em reais, 19 entradas vazias, incluindo volume. Zero requer digitação. Aritmética em centavos e pontos-base. Campo ausente ou inválido mantém N/D.|Não grava, não envia e não alimenta o motor. Exemplos isolados em src/marketing/scenarios.ts. test/validation.test.ts e test/display.py|
|Worker, src/policy.ts e src/db.ts|Sessão, origem e autorização existentes. Ambiente operacional por padrão. /api/engine continua validando ações manualmente.|/api/sim, /api/design, /api/marketing e /api/review bloqueados inclusive em chamada direta. Só o Worker descartável de testes injeta funções de laboratório e transporte em ambiente fixture. JSON, query, JWT ou flag de texto não injetam funções. test/integration.mjs|
|src/core.ts, src/team.ts, src/evidence.ts, src/assessment.ts, Commercial e estúdios|Perfis e agenda continuam disponíveis. Nenhuma leitura de study/* em operação. O material histórico não ganha confiança por conter URL, data ou verified=true.|Estudo, rankings, demonstrações e antigos cálculos de oportunidade permanecem no código para testes isolados. test/laboratory.ts reúne as entradas antigas. Não publicar prévias nem testes como assets.|
|Fila, memória, relatório e agenda em src/engine.ts|A coluna tasks.input_policy é preenchida no servidor. live-v1 identifica a política de entrada, sem certificar o conteúdo. Uma execução anterior continua auditável com aviso de evidência não verificada.|Sem texto, resultado, plano, erro livre, memória ou nova ação sobre tarefas antigas. Marketing e revisões de laboratório não aparecem na fila. Histórico de transições, execuções e ledger fica no banco. Memória operacional exibe o tipo de tarefa e não realimenta prompts. A agenda só cria verificações locais. Cron QA continua inerte.|
|NEXUS, IRIS, SENTINEL e fluxo em src/agents/runtime.ts|trace conta tarefas do próprio fluxo e política. NEXUS conserva compilador, dependências, revisão e execução manual. SENTINEL pode sinalizar lacunas.|34 rotas individuais e 123 seleções de plano após retirar base_demo. Sem redistribuir propostas antigas. Confirmações, pausa, corrida, limites e reservas continuam exigidos. test/activation.test.ts, test/agent-contract.test.ts|
|ATLAS, MERCURY, TITAN, APOLLO em src/agents/tools.ts|Os temas são termos de pesquisa. evidence e economics devolvem lacunas, sem varejo validado nem custos calculáveis. catalog usa D1 e supplier usa somente referência CJ no cache.|Sem fonte, o segundo turno analítico admite respostas fechadas de indisponibilidade e sem_prova. O parser confere novamente o texto. Falhas não produzem resumo inventado. Sem consulta comercial automática.|
|ORION, PIXEL e VISION|Conceitos textuais para revisão, sem prova de campanha, geração de mídia ou resultado. Sem fonte, exigem sem_prova e rejeitam números e alegações comerciais filtradas.|Textos do usuário e do modelo não são fatos nem autorização. O filtro linguístico não garante a verdade de toda frase. A barreira decisória é a separação entre texto, dados de ferramentas e ações permitidas. Não há promoção de prosa a cadastro ou evidência.|
|Shopify em src/shop-store.ts e /api/shop|Ponteiro da loja para execução completa, versão 2026-10, etapa de verificação, custo registrado, período coerente e escopos recalculados. Mais de 24 h é desatualizado. A API verifica o ponteiro antes e depois da página.|Com retrato válido vazio, zero produtos, variantes e níveis é contagem observada. Sem retrato ou escopo de local, N/D para a informação indisponível. Zero níveis não é saldo zero. Estágio parcial, ID divergente, campo fora da projeção ou simulação marcada bloqueiam a exposição. test/real-only.test.ts e test/integration.mjs|
|CJ em src/cj.ts e conectividade|Só C4 concluída, escopo exato, fonte, unidade, estado, 10 pontos, data, preço e peso coerentes e cache de 15 minutos. A data observada acompanha a referência. Falha ou ausência não vira oferta.|Autenticação não comprova leitura. Sem inferir estoque, entrega, cotação ou fornecedor aprovado. Sem alteração de chave, cofre, limite ou autorização.|
|Logs e aprovações|Eventos antigos têm metadados e rótulo de arquivo. Recusas de leitura usam códigos fixos. Ledger técnico conserva reservas e encargos anteriores.|A política não corrige retroativamente nem exclui dados. A origem pressupõe D1 sob controle do Worker e separação de bancos. Uma cópia forjada idêntica ao contrato por quem tem escrita direta no D1 não pode ser autenticada só pelo esquema.|

## Shopify e diagnóstico

No código do #18 as páginas 6, 7 e 8 correspondiam a Catálogo, **Locais** e Estoque. A ação compartilhada enviava POST /api/run com actor Shopify. A Central de agentes tinha também POST /api/engine com op probeShop. A disponibilidade agregada em connected escondia o motivo do bloqueio. A informação de QA repassada pela coordenação descreve pausa ativa, leitura desligada e último retrato concluído com cinco páginas e 39 pontos. Não há prova de que o print tenha gerado erro no provedor. Nada foi reproduzido na loja.

- Pedidos tem página própria sem botão de consulta. read_orders está fora do contrato. Nenhuma consulta ou inferência de pedidos ou faturamento.
- Catálogo, Locais e Estoque consultam páginas salvas no D1. Produtos e variantes exigem read_products e read_inventory. Sem read_locations, locais e níveis ficam indisponíveis. Escopos excessivos impedem a leitura. Conectividade mostra o que foi observado anteriormente, não validade atual garantida.
- As duas entradas de leitura usam src/shop-sync.ts. GET do estado não inicia lote. Para iniciar uma página, somente em QA autorizado, o servidor verifica sessão Admin, titular, origem, configuração, rotação declarada, escopo confirmado, validade conhecida, pausa, lock, intervalo e limite diário. A validade de Client Credentials depende do grant em uma leitura autorizada. Uma lease de execução concluída não ocupa a próxima.
- Em pausa ou com SHOP_READ_ENABLED desligado, apenas consulte o retrato. Não altere flags para investigar. Com token expirado, configuração incompleta ou escopo recusado, encaminhe ao titular. HTTP 401/403 do provedor exige revisão de acesso. Em 429 ou limite GraphQL aguarde a janela indicada. Erro de contrato exige análise do lote. Não repetir às cegas. Lote em andamento usa o mesmo run e índice, uma confirmação por página. Após expiração a tentativa de encerramento falha antes do transporte. Nova execução exige autorização. Falha de página preserva o ponteiro anterior.
- Os logs usam SHOP_PAUSED, SHOP_DISABLED, SHOP_VIEWER e outras categorias fixas. O último erro do lote é sanitizado. Sem mensagens brutas de provedor, cabeçalhos ou respostas de autenticação. N/D também pode indicar metadados insuficientes de um retrato antigo. Não completar por inferência.

## Reprodução segura

Node 24 e Python 3.11+, checkout limpo, sem arquivos privados ou configuração externa. A instalação usa o lockfile. Os testes usam SQLite em memória, Miniflare/D1 descartável, transporte substituído e credenciais sintéticas locais. Não use o D1 operacional.

~~~sh
npm ci --no-audit --no-fund
WRANGLER_SEND_METRICS=false STUDY='' npm run check
~~~

Com Playwright Python e Chromium disponíveis localmente, aponte CHROMIUM para o executável instalado ou use o navegador padrão do Playwright.

~~~sh
python3 test/display.py
python3 test/agents-ui.py
~~~

Evidência local desta revisão em 28/12/2026

- Typecheck e build aprovados. 149 testes unitários e de contrato, 34 de integração, 183 aprovados no total. Uma reconciliação privada ignorada, zero falhas. O workflow público padrão verifica o PR sobre a branch do #18. Consulte o check do commit para o resultado remoto.
- Exemplos adversariais incluem study com verified=true, memória livre, proposta antiga com base_demo, flags falsas de laboratório, acesso alternativo, linha sintética, ponteiro trocado, replay e escopo de pedidos. As dez assistidas foram verificadas com dois turnos interceptados e ledger local. Os testes cobrem também 301 produtos e variantes, atraso, retomada, concorrência, proteção de origem e falta de autorização.
- Chromium 158 em 390 e 1440 px com rotas interceptadas. Navegação, diferença entre N/D e zero, leitura desabilitada, confirmação por teclado, HTTP 403 sem repetição, calculadora, agentes, plano, distribuição e conectividade. Os dois scripts são verificações locais separadas da CI. Não há prova nova de acesso externo, saldo, emissão ou C4.

## Migração e reversão para eventual QA autorizado

1. Manter pausa e agenda desligada. Antes de qualquer mudança autorizada, verificar isolamento de QA, ausência de lote ou tarefa ativa, exportação restrita, restauração em destino descartável, integridade, contagens e ponteiros. Não copiar dados reais para o repositório. Não substituir D1 nem regenerar credenciais.
2. Em laboratório, test/real-only.test.ts aplica 0001–0009, insere histórico, ensaia 0010 dentro de transação e testa rollback. test/integration.mjs aplica as dez migrações e verifica a restauração de 23 tabelas selecionadas, inclusive registros, ledger, ponteiro, filas e cofre sintético. Esse teste não constitui backup remoto.
3. Só após autorização separada, aplicar migrations/0010.sql uma única vez antes do novo Worker. Conferir PRAGMA table_info(tasks) e contagem anterior de tarefas. A única alteração é a coluna anulável input_policy. Registros anteriores permanecem NULL. Não fazer backfill por data ou rótulo. Não reexecutar pendências antigas automaticamente.
4. Gerar dist limpo do mesmo commit do Worker. No multipart de Static Assets da Cloudflare, definir Content-Type **em cada parte** conforme a extensão. Usar text/html para index.html, application/javascript para .js e text/css para .css. Não aplicar application/octet-stream ao índice ou ao conjunto. Verificar manifesto, hashes, cache, ausência de Content-Disposition de anexo e tipos de resposta no navegador autenticado. Manter Access, hosts, previews, bindings e ausência de cron de QA.
5. Conferir acesso negado sem sessão, acesso do titular, histórico somente leitura, ausência de amostras, retrato anterior e bloqueios sem iniciar provedores. Comparar ledger, registros CJ, ponteiros e trilhas antes e depois. Em divergência, manter QA restrito e pausado. Reverter Worker e assets juntos para a versão anterior autorizada, mantendo a coluna extra, sem DROP e sem apagar execuções. O #18 reabre conteúdos legados, portanto não liberar esse painel para uso operacional. Recuperação de banco só após reconciliação e autorização própria.
