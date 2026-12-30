# Etapa 1 · Ensaio privado Gubo no QA

**NO-GO comercial.** Escopo da primeira entrega técnica de fornecedores. O commit de reconciliação `90c885d1ca9a1729a24c6f378f062d06ad3d5031` parte da main `526aa2d9cf4c6c12cb99625c64d944b2ed4c0f0b` e reproduz a árvore homologada do PR #35 `1ede1cfa8a5bbbd7b3a18cfb8a788f6eee159d83`. A correção do ORION permanece intacta. O fluxo a seguir é outro commit. Os testes usam interceptadores. Nenhum resultado do laboratório comprova ativação, pedido ou frete remoto.

## Limites e configuração futura do QA

O [leitor restrito](GUBO-SANDBOX.md) mantém `GUBO_TEST_API_KEY`, seus escopos, limites e flags. O ensaio novo usa **somente** `GUBO_FLOW_TEST_KEY`, secret independente de teste no Worker QA. Recusa a chave do leitor, prefixo live e ausência de prova de modo. Não inserir valores no painel, repositório ou logs. Não alterar a chave anterior. Nenhuma chave criada nesta entrega.

As seis flags novas de [wrangler.qa.toml](wrangler.qa.toml) começam em `false`. A [verificação local](tools/prepare_qa.py) recusa modelo com qualquer uma ligada. Para homologação posterior sob controle de Dot e Eduardo, verificar antecipadamente conta de teste, chave personalizada, conexão manual, ausência de endpoints de teste e autorizações de cada etapa. O código não consulta, cria ou muda webhooks. A Gubo pode entregar eventos reais a endpoints de teste existentes.

| Flag exclusiva do ensaio | Efeito quando autorizada |
|---|---|
| GUBO_FLOW_ENABLED | Habilita o fluxo privado no QA com Access do titular, Admin e mesma origem |
| GUBO_FLOW_SCOPE_CONFIRMED | Exige conferência externa prévia além da validação no servidor |
| GUBO_FLOW_WEBHOOKS_OFF_CONFIRMED | Declaração humana de ausência de destinos de teste antes de qualquer escrita fictícia |
| GUBO_FLOW_CREATE_ENABLED | Autoriza apresentar criação sintética para confirmação separada |
| GUBO_FLOW_PAY_ENABLED | Autoriza apresentar pagamento fictício para confirmação separada |
| GUBO_FLOW_SHARE_ENABLED | Permite apenas o último sinal técnico local em Assistida, mediante menção explícita à Gubo |

Entrar em **Operações → Gubo · Ensaio privado**. Fila pausada e agenda desligada em repouso. Ação manual exige janela autorizada com fila retomada e agenda desligada. O servidor confere o controle antes e depois de cada chamada e na persistência de sucesso. Nenhum cron, chamada no carregamento ou repetição automática. O temporizador do painel apenas calcula validade local.

Cada ação começa por `GET /conexao`. O servidor exige conexão ativa, modo teste no corpo e cabeçalho, prefixo correspondente, validade suficiente e pagamento `aguardar`. Cada resposta requer `Gubo-Modo: teste`. Apenas o conjunto de escopos abaixo é admitido, sem permissões de carteira, cancelamento ou vínculo. Usar apenas os escopos mínimos da janela. Se usar uma chave para o ciclo completo, precisa da união dos cinco escopos. Os controles de escrita permanecem separados.

| Ação e escopo mínimo | Aceite e bloqueio |
|---|---|
| Prévia · catalogo:ler | Primeira página de até dez variantes. Uma unidade do SKU padrão exato `DROPAI-ECO-ESS01-ALG-ÚNICO`, disponibilidade informada e preço de referência em centavos BRL. Quantidade e reserva continuam N/D. |
| Cotação · catalogo:ler + fretes:cotar | Revalida preço, identidade e vínculo da prévia de até 15 minutos. POST /fretes/cotacoes apenas para região permitida, uma unidade, opção mais barata. Aceita 201 pronta com preço, serviço, prazos, validade e item coerentes. Recusa simulação, CEP divergente, 202 e opção incoerente. |
| Criação · catalogo:ler + pedidos:ler + pedidos:criar | Reconfere a prévia e o preço mostrado. POST /pedidos/por-variante só com cenário reservado 00000-400, destinatário inventado, documento de exemplo da documentação oficial e sem telefone ou e-mail. Atraso esperado. Apenas 201 consistente. Se recebido, aguardar leitura manual de valor. |
| Pagamento · pedidos:ler + pedidos:pagar | Exige controle manual, valor aprovado em centavos e GET de reconferência de ID, marcador, referência, versão, modo, endereço de cenário, variante, pagamento pendente e total. O frete deve ser simulado. POST /pedidos/{id}/pagar inclui valor esperado. **HTTP 202 não confirma pagamento**, mesmo se o corpo sugerir sucesso. Não reenviar. |
| Consulta · pedidos:ler | Uma leitura manual por clique. Se a criação ficou incerta e não há ID, consulta por referência fixa com no máximo dois resultados, exigindo exatamente um, seguida de GET por ID. Confirma somente estado compatível, versão monotônica, marcador e modo de teste. Após o pagamento, exige estado pago e data para admitir confirmado. Rastreio aceito só no formato fictício da Gubo, exibido apenas como presença conferida. |

A prévia do catálogo, a cotação regional de transportadora e o total de pedido fictício são três registros distintos. CEPs comuns podem produzir **cotação real de transportadora** mesmo em modo teste, sem cobrança segundo a Gubo. A validade declarada é de até 30 minutos. O código admite até um minuto de tolerância de relógio. Não confundir com custo entregue, tributação, estoque, preço de venda, reserva ou margem. Os CEPs ficam fixos no servidor. O navegador só seleciona a região. Nenhum dos cinco pode entrar no pedido.

| Região | Referência pública para cotar |
|---|---|
| Norte | [Manaus, 69080-900](https://www.gov.br/conarq/pt-br/servicos-1/consulta-as-entidades-custodiadoras-de-acervos-arquivisticos-cadastradas/entidades-custodiadoras-no-estado-do-amazonas/universidade-federal-do-amazonas) |
| Nordeste | [Recife, 50670-901](https://www.gov.br/conarq/pt-br/servicos-1/consulta-as-entidades-custodiadoras-de-acervos-arquivisticos-cadastradas/entidades-custodiadoras-no-estado-de-pernambuco/hospital-das-clinicas-da-universidade-federal-de-pernambuco) |
| Centro-Oeste | [Brasília, 70067-900](https://goias.gov.br/governo/wp-content/uploads/sites/11/2021/01/CADASTRO-DE-AUTORIDADES-26-91.pdf#page=76) |
| Sudeste | [São Paulo, 01310-100](https://gubo.com.br/docs-api/fretes) |
| Sul | [Curitiba, 80060-000](https://paranafazciencia.uvpr.pr.gov.br/aqui-se-faz-ciencia/universidades-publicas-no-parana/) |

## Recuperação e auditoria

- O comando `guboFlow` em `POST /api/procedures` exige intenção UUID, revisão atual, etapa e confirmação correspondente. Campos extras, CEP livre, destino, pedido externo, URL ou SKU do cliente são recusados. Reserva atômica por comparação do valor anterior em D1, intervalo de 60 segundos e exclusão de até 110 segundos se houver interrupção. Até 16 tentativas por dia UTC no novo fluxo, três prévias, uma cotação por região e seis consultas de pedido. Falhas após reserva consomem tentativa. A Gubo aplica ainda limites por chave, loja e IP.
- A referência é única e fixa para este exercício. Marcador aleatório em metadados impede vincular outra tentativa com a mesma referência. O servidor persiste as chaves de idempotência e travas antes dos POSTs de criação e pagamento. Cada um tem **uma tentativa permanente** por ensaio, inclusive após erro, expiração, troca do dia ou interrupção. Nenhuma rota de reset. O cliente não recebe ID do pedido, marcador, chaves ou payload. A consulta de estado resolve somente o ensaio correspondente. Se o vínculo permanecer incerto, manter bloqueado e revisar o registro da Gubo com o titular.
- Sem migração. O registro privado `qa/gubo/flow-v1` em `records` conserva o estado mínimo, a impressão do vínculo, o identificador opaco necessário ao GET, cotações resumidas e os últimos 40 resultados técnicos. Contadores ficam em `quota` sob `gubo-flow/`. Nada de destinatário, documento, payload, chave de API, rastreio ou mensagens externas em logs. A leitura antiga continua com cotas independentes.
- Quando explicitamente habilitado, o sinal técnico para NEXUS, TITAN, APOLLO e SENTINEL informa somente etapa bem-sucedida e data em até 15 minutos, marcado como teste sem valor comercial. Nenhum agente recebe ID, SKU, localização, preço ou poder de ação. A autorização não altera os contratos `sem_prova`. Os demais perfis e a fila permanecem independentes.
- O acompanhamento é por consulta manual. Não há avanço de etapa via API, recarga, mutação de carteira, envio, webhook, integração de escrita ou gatilho Shopify. Após confirmado, a Gubo só simula expedição mediante avanço separado em seu ambiente de teste. Sem ele, rastreio permanece N/D. O app oficial Gubo na Shopify é o futuro responsável exclusivo pelo fulfillment. DropAI não espelha pedidos comerciais.
- A ativação da produção requer criação, pagamento e acompanhamento de teste, saldo real, limites e decisão do titular na Gubo. **Nenhuma dessas habilitações comerciais faz parte deste PR.** O documento de exemplo e o cenário atrasado ainda precisam de validação remota. Se o contrato divergir, preservar a recusa e não substituir por dados reais.

## Reprodução e reversão

Node 24 com dependências do lockfile. Executar `node --experimental-strip-types --test test/gubo-flow.test.ts test/gubo-panel.test.ts` e `WRANGLER_SEND_METRICS=false STUDY='' npm run check`. Testes locais interceptam provedores, inclusive no Worker HTTP e D1 descartável. O painel também é exercitado com Chrome na CI pública ou com `CHROMIUM` apontando para executável instalado. Homologação remota permanece separada.

Antes de eventual versão QA, conferir backup restaurável, D1 isolado, fila pausada, agenda OFF, flags false, Access e segredo anterior intactos. Assets multipart por arquivo com `text/html`, `application/javascript`, `text/css`. Para voltar, pausar, desligar controles novos, restaurar Worker e assets da versão anterior homologada e conservar banco, segredos, travas, quotas e ledger. Não voltar a um backup anterior à última tentativa sem reconciliação independente. Nenhuma limpeza de teste no provedor.

Fontes oficiais consultadas em 29/12/2026, sem acessar a API da conta. [Modo teste](https://gubo.com.br/docs-api/modo-teste), [produção](https://gubo.com.br/docs-api/producao), [autenticação](https://gubo.com.br/docs-api/autenticacao), [conexão](https://gubo.com.br/docs-api/conexao), [convenções](https://gubo.com.br/docs-api/convencoes), [fretes](https://gubo.com.br/docs-api/fretes), [criação](https://gubo.com.br/docs-api/criar-pedido), [pedidos](https://gubo.com.br/docs-api/pedidos), [pagamento](https://gubo.com.br/docs-api/pagar), [acompanhamento](https://gubo.com.br/docs-api/acompanhar) e [rotas de teste](https://gubo.com.br/docs-api/teste).
