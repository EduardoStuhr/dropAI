# 10B · decisão de prontidão

**NO-GO para venda e produção.** Corte histórico em 28/12/2026, com diagnóstico de 21h17 BRT. Base [#22](https://github.com/EduardoStuhr/dropAI/pull/22) em `f378f42582d92b005297a5eb7a228beaf8c1a760`, [CI da base](https://github.com/EduardoStuhr/dropAI/actions/runs/52414756134). Versão do contrato 10B.1. A implantação da pilha e a produção não foram consultadas neste trabalho.

## Como interpretar o painel

Em **Prontidão**, o titular pode abrir 15 áreas, conferir os dez perfis, separar o histórico do diagnóstico e exportar JSON. Cada leitura de `GET /api/readiness` monta uma fotografia datada. A exportação refaz a leitura, sem anexar conteúdo de tarefas, nome da loja, clientes, identificadores de provedor ou valores de credenciais. Guardar o arquivo internamente. Ele pode ser editado fora do painel e não é aceito como entrada. O horário consta em UTC no JSON e em Brasília na interface. A base exibida identifica o código de origem, não o SHA instalado.

- **Implementação** identifica controles do código e ensaios locais. Não comprova sua ativação remota.
- **Histórico** reproduz o relato identificado de Dot no corte acima. Testes e restaurações remotas são informados pelo coordenador, sem nova execução. O histórico não alimenta ferramentas ou decisões.
- **Leitura atual** usa D1 de QA e configuração local ao Worker, sem consulta de provedor comercial. Reutiliza a validação do ponteiro Shopify e das cadeias de fontes do #22. Recusa evidência ausente, vencida, sem revisão, substituída ou com vínculo rejeitado. Uma leitura pode envelhecer imediatamente e não bloqueia alterações concorrentes. Reabrir para atualizar.
- **Autorização** sempre ausente. Sem POST de aprovação, importação de parecer, escore ou rota de lançamento. Atestar checklist ou editar a interface não altera a regra do servidor. Falha de sessão ou dados deixa a decisão em NO-GO. Um GO futuro exigiria revalidar as evidências, resolver os bloqueios e registrar autorização humana atual, expressa, específica e separada por finalidade. Nenhuma decisão por si publicaria algo.

## Matriz e sequência recomendada

| Ordem e responsável | Prova disponível | Evidência faltante para prosseguir |
|---|---|---|
| 1 · Dot, segurança | Access do titular, Admin, sessão, origem, limites e pausa testados localmente. Dot reportou #20/0011 e #21/0012–0013 em QA e restaurações. #22 com 220 PASS e 1 SKIP | Conferir SHA efetivo, separação QA/produção, backup recuperável, integridade, recusa de acesso, rotação segura, menor privilégio, agenda desligada e rollback. Sem presumir #22 publicado |
| 1 · Dot e titular, IA | No corte, 22 tarefas históricas, 38 registros e USD 0,004148 estimados. Dez perfis textuais antes de REAL ONLY. Plano NEXUS com quatro tarefas e APOLLO dependente de ATLAS, TITAN e MERCURY | Conferir tetos e cobrança separadamente. A tela mostra a última Assistida live-v1 por perfil com data, correlação das duas rodadas no ledger e aprovação da tarefa. Texto não prova mídia, pesquisa externa, compra ou capacidade presente |
| 2 · Dot, Shopify | Retrato informado 2026-10 com 0 produtos, 0 variantes, 0 níveis e 1 local. Apenas read_products, read_inventory e read_locations | Vínculo real do produto e atualização autorizada. Sem read_orders. Nenhuma leitura de cliente |
| 2 · Dot e titular, CJ | Autenticação anterior e duas leituras C4 falhas. Sem variante aprovada. Estoque e frete não testados | Decidir separadamente sobre diagnóstico único. Mesmo com rota positiva, conferir identidade e obter referência válida em fluxo distinto. Sem recuperar IDs de tentativas passadas |
| 3 · Comercial e operações | Seleção do operador é hipótese. Pesquisa de demanda, preço comparável e amostra N/D | Validar amostra, direitos, segurança, quantidade, origem, depósito, entrega e reversa da mesma variante. Medir demanda por mercado e período comparável |
| 3 · Financeiro | BCB N/D no corte. Mesmo revisado, serve apenas para câmbio. Margem e CAC N/D | Conciliar custos de compra, serviço de frete, tributos, taxas, devoluções e preço efetivo por unidade, moeda e janela. Demonstrar contribuição após CAC, capital de giro até repasse e reserva para devoluções |
| 4 · Titular, contador e jurídico | Marca, domínio, políticas e aprovações fiscais N/D | Revisão humana de importação, emissão, consumidor, privacidade, direitos e responsabilidade antes de qualquer oferta |
| 4 · Marketing | Estúdio privado e planos. Sem mídia, licença, anúncios, métricas ou consentimento comercial validados | Confirmar versão, direitos, afirmações, finalidade, autorização de divulgação e orçamento próprio |
| 4 · Operações e financeiro | Checklist e contrato isolado. Sem checkout, pagamentos, fulfillment ou suporte homologados | Demonstrar em ambiente autorizado reserva, atendimento humano, entrega, cancelamento, devolução, reembolso, conciliação e contingência |
| 5 · Titular | Nenhuma liberação registrada | Revisar novamente todos os itens vigentes. Decidir separadamente sobre merge, QA, produção, venda, marketing e gastos |

O custo adicional deste trabalho foi R$ 0. Os tetos informados de USD 0,15/dia e 4,50/mês não são saldo nem permissão de gastar. O painel consulta o menor teto configurado entre ambiente e D1 e mostra custo acumulado somente com lançamentos precificados. Reservas e limites por modelo, chamada e tarefa continuam no motor. Não há recarga automática implementada. Configuração de faturamento da conta, saldo, custos de amostras, taxas, operação e capital necessários seguem N/D. Manter recarga automática desligada e confirmar isso antes de autorizar consumo.

## CJ • diagnóstico sem repetição

Documentação pública consultada em 28/12/2026. [Produto, seções 1.5 e 2.1](https://developers.cjdropshipping.com/en/api/api2/api/product.html), [pontos](https://developers.cjdropshipping.com/en/api/api2/standard/points.html) e [códigos de erro](https://developers.cjdropshipping.com/en/api/api2/standard/ps-code.html).

- A implementação C4 usa GET em `/product/variant/query` com um parâmetro `variantSku=CJGJ1734054-Gray`. O formato coincide com o contrato publicado, que devolve lista em data. O relato do #19 traz HTTP 400 e CJ 1600300. Indica recusa de parâmetros, sem identificar qual condição do servidor falhou. Não demonstra credencial inválida ou SKU inexistente. **C4 permanece pendente.** Uma página varejista não comprova acesso à API, saldo ou custo.
- O painel distingue o fato relatado e o código exato, quando ainda disponível em provider_checks com origem externa de QA e data compatível com a falha. Ausência ou substituição desse diagnóstico gera N/D. Não reconstruir identificadores, alterar o cache ou substituir a tentativa anterior.
- A outra rota GET `/product/query` permite somente um dos identificadores como critério. A sonda envia exclusivamente o mesmo variantSku fixo e verifica **uma** ocorrência exata em data.variants. Não importa valores, preço, PID, VID, peso, estoque ou frete. Resposta com HTTP diferente de 200, código diferente de 200, result diferente de true, erro, ambiguidade JSON, mais de 128 KiB, mais de 200 variantes ou SKU ausente/duplicado não produz correspondência. Timeout de 8 s, sem redirecionamento, fallback ou retry. A projeção fechada de diagnóstico é a única informação do corpo registrada.
- **Desligada por padrão.** O endpoint separado `POST /api/cj-details` exige QA com Access do titular e Admin, mesma origem, JSON, UUID, dia UTC corrente e confirmação específica do teste de dez pontos. Sem consulta livre. Não faz parte das ferramentas de agentes. Três tentativas por minuto no endpoint e 30 leituras por minuto no relatório. Sem permissão nesta entrega para ativar ou chamar.
- Em eventual janela autorizada, exigir par vigente do cofre, CJ_ROTATED confirmado, configuração de QA válida, CJ_DETAILS_ENABLED em true, CJ_READ_ENABLED explicitamente false, autenticação, estoque e frete desativados, CJ_DAILY_POINTS e CJ_REQUEST_POINTS iguais a 10. Nenhuma emissão ou renovação pela sonda. Pausa ou agenda ativa impedem execução. As duas rotas custam 10 pontos cada segundo a tabela. Reserva atômica em supplier_reads, escopo diagnostic:product-query:v1, bloqueada por qualquer reserva no dia UTC, pendência ou intervalo de 1,1 s. Uma falha também consome a reserva interna. Não equivale ao débito efetivo informado pela CJ.
- **21h17 BRT de 28/12 já pertence a 29/12 UTC.** A consulta informada consumiu a janela compartilhada. Virar o dia não concede autorização. Na dúvida ou em interrupção, preservar o ledger e investigar antes de qualquer decisão. Não testar C4, renovar credencial ou ativar a cadeia logística para esclarecer esse erro.

## Evidências locais e limites

Node 24.24.0, checkout baseado no #22. Instalação reproduzível no runner público padrão com o lockfile. Nenhum estudo privado ou segredo necessário.

```sh
npm ci --no-audit --no-fund
WRANGLER_SEND_METRICS=false STUDY='' npm run check
export CHROMIUM=/caminho/para/chromium
python3 test/display.py
python3 test/sources-ui.py
python3 test/agents-ui.py
PREVIEW_DIR=/diretorio/temporario/existente python3 test/atelier-ui.py
```

- Typecheck e build aprovados. 191 testes unitários e de contratos aprovados, 1 estudo privado ignorado e 36 integrações aprovadas. Total 227 PASS, 1 SKIP, 0 FAIL. Regressões dos dez perfis, DAG, orçamento, pausa, Access, Shopify, CJ e BCB com rede de negócio interceptada.
- [Relatório](test/readiness.test.ts), [cofre e corrida](test/cj-auth.test.ts), [cadeia e rejeição](test/sources.test.ts), [HTTP com Access sintético](test/access-http.mjs). Incluem tentativa de forçar GO, fixture, publicação, campos livres, PII, falha de leitura, janela UTC ocupada, limite, erro CJ e diagnóstico sem valores privados.
- D1 local, restauração de 32 tabelas selecionadas em destino temporário. Chromium 158 interceptado a 390 e 1440 px, quatro scripts com Playwright, incluindo as seções da auditoria, navegação por teclado, bloqueio da sonda e leitura do JSON baixado. Navegador separado da CI. Nenhum destes resultados equivale a teste do ambiente de QA.

## Release e reversão • somente instruções para Dot

1. Após autorização, confirmar #22 e migrações até 0015 em QA. Manter pausa, cron e agenda desligados, gates externos e CJ_DETAILS_ENABLED desligados. Conferir D1 isolado, backup restrito e restauração local com integridade, contagens, ledger, supplier_reads, cofre, vínculos e ponteiros. **Sem migração ou seed em 10B.**
2. Somente em QA autorizado, Worker e assets do mesmo SHA. Em multipart usar por arquivo HTML `text/html`, JS `application/javascript` e CSS `text/css`. Não usar octet-stream. Verificar tipos servidos e acesso negativo, titular, exportação, ausência de dados pessoais e ausência de chamadas comerciais. A leitura do relatório registra contadores locais de limite.
3. Para reverter manter a pausa, desligar a sonda e restaurar Worker e assets do #22 verificado. Preservar D1, inclusive cotas, leituras pendentes e reservas do diagnóstico. Sem DROP, reset de cota ou reconstrução de cache. Conferir o estado de novo antes de reativar qualquer recurso. Se a versão efetiva não for #22, interromper o rollout e preservar a versão instalada.
