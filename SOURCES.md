# 05B.12 • Fontes de negócio em QA

Base [#19](https://github.com/EduardoStuhr/dropAI/pull/19) em [0053d9b](https://github.com/EduardoStuhr/dropAI/commit/0053d9ba76b678c80437e8933c5c02ab4a1ae73f). Revisão documental de 28/12/2026. Entrega para auditoria. Nenhuma chamada de negócio, compra, alteração de credenciais, ativação, migração remota ou publicação nesta etapa. Gasto incremental R$ 0.

## O que é possível verificar

| Página | Registro e autoridade | Validade máxima | Limite de uso |
|---|---|---|---|
| Radar | O titular indica um dos temas de pesquisa permitidos e revisa o vínculo | 30 dias | Não cria produto, oferta ou venda. A base comercial nasce vazia. |
| Mercado | Preço por peça informado pelo titular, data BRT e centavos BRL | 7 dias da data, limitado ao candidato | Mesmo revisado permanece uma declaração. Excluído dos agentes e do cálculo. |
| Mercado | Banco Central do Brasil, SGS 1, dólar venda diário, BRL por USD em décimos de milésimo | Menor entre 24 h da coleta e quatro dias da data da série às 00h BRT | Contexto cambial. A data da série não informa o instante de publicação. Não cobre spread, impostos ou demanda de um item. |
| Fornecedores | Preço unitário em centavos USD e gramas da variante exata CJGJ1734054-Gray, C4, tema cabos | 15 min do início da leitura, limitado ao candidato | Apenas reaproveita cache completo de 10 pontos. Vincular no painel não chama a CJ. |
| Fornecedores | Unidades informadas pela CJ por área CN para o mesmo VID | 15 min no máximo, limitado a C4 | Zero apenas se o total foi explicitamente informado. Sem linha CN é N/D. Sem reserva ou promessa de disponibilidade. |
| Fornecedores | Faixa de frete estimado das modalidades retornadas, uma peça CN → BR, centavos USD | Limitada à variante vigente e a estoque CN positivo revisado | Sem CEP, escolha de depósito, tributos ou garantia de entrega. |

**Como ler o painel.** Indicar tema → revisar no Radar → consultar o contexto ou registrar indicação em Mercado → vincular o cache C4 em Fornecedores → revisar variante → consultar e revisar estoque → consultar e revisar frete. Cada leitura externa tem ação e confirmação próprias. Atualizar fontes relê apenas o registro local. Conferir origem, data, escopo, unidade, identificador e lacunas antes de revisar. A tela diferencia ausência, falha, pendência e expiração. O relógio local sinaliza vencimento e o servidor decide a elegibilidade a cada uso. Recarregar para ver decisões de outra sessão.

**Demanda, preço independente por produto e margem continuam N/D.** Não foi estabelecida fonte primária autorizada com identificação compatível para os três temas. Nenhum scraping ou importação do estudo. Para incluir uma fonte de varejo, obter autorização de coleta e redistribuição e contrato de leitura com cota e custo documentados. Exigir identificador de item e variante, mercado, unidade, moeda, condição, janela, data e método. Para demanda, exigir métrica de vendas ou procura definida e auditável. Anúncios e visualizações não bastam. Fazer correspondência revisada, implementar caminho fixo, limites, projeção sem dados pessoais e testes de contrato, expiração e revogação. Submeter ao titular uma liberação independente em QA antes de qualquer coleta. URL, texto, modelo e revisão isolada não criam evidência independente.

## Fontes e limites documentais

- [Banco Central do Brasil, catálogo SGS 1](https://dadosabertos.bcb.gov.br/dataset/1-taxa-de-cambio---livre---dolar-americano-venda---diario) e [recurso JSON](https://dadosabertos.bcb.gov.br/dataset/1-taxa-de-cambio---livre---dolar-americano-venda---diario/resource/4494fe1f-a3f9-4aba-a342-17dfea6f370a). Dados abertos, ODbL 1.0, atribuir ao BCB e revisar condições antes de redistribuir. Sem credencial ou tarifa por consulta identificada. Sem garantia de disponibilidade. Somente GET em `https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados` com formato JSON e intervalo de sete datas gerado no servidor. Datas ascendentes, decimal positivo, até 8 KiB e 7 s. Sem redirecionamento. `BCB_READ_ENABLED=true` é condição futura, padrão desligado. Uma tentativa por hora e quatro em 24 h. Boletim repetido não renova TTL.
- [CJ API 2.0, produto](https://developers.cjdropshipping.com/en/api/api2/api/product.html). C4 usa GET `/product/variant/query`. Estoque usa apenas GET `/product/stock/queryByVid`, mesmo VID, `countryCode=CN`, `areaId` único e `totalInventoryNum` inteiro. Não somar campos antigos, estoque CJ e fábrica. Não equiparar área a depósito expedidor. IDs ambíguos e respostas incompatíveis ficam indisponíveis.
- [CJ, logística](https://developers.cjdropshipping.com/en/api/api2/api/logistic.html). POST de cálculo `/logistic/freightCalculate` com países fixos e um produto de quantidade 1. Somente mínimo e máximo de `logisticPrice` em USD e contagem de opções. Sem `zip` ou `storageIdList`. CEP específico ou origem por depósito exigiriam novo contrato autorizado e mapeamento do depósito. Ausência de modalidade não equivale a frete grátis. Estoque e frete têm limite de 128 KiB e 8 s cada.
- [CJ, pontos](https://developers.cjdropshipping.com/en/api/api2/standard/points.html) e [autenticação](https://developers.cjdropshipping.com/en/api/api2/api/auth.html). API autenticada sujeita a condições da conta, sem redistribuição prevista. Referência documental de 50 mil pontos diários, ciclo UTC, limites de frequência e reposição por minuto. Possível suspensão após 30 dias sem transação, reativação manual em caso de 1600014. Não inferir quota, saldo, permissão ou custo monetário da conta. Cada rota selecionada consome 10 pontos segundo a tabela. Conferir regras vigentes antes de autorizar cada teste.

## Proteções e persistência

[Worker](src/worker.ts) e [contrato](src/sources/api.ts) exigem QA com Access verificado, titular e sessão Admin. POST sob proteção de origem existente. GET /api/sources sem cache projeta até 100 registros priorizando os vigentes e dez tentativas não concluídas. POST aceita somente campos fechados e UUID de ação. Sem URL livre, instrução, identificador externo escolhido pelo cliente, CEP ou token.

- `collect` exige `op,id,kind,topic,parent,confirm` com confirmação verdadeira. Candidato em cabos, mala ou rolo e câmbio BR sem pai. Indicação manual exige também data YYYY-MM-DD e preço positivo em centavos até 10 milhões. Indicação e variante referenciam candidato revisado. Estoque e frete referenciam variante revisada. Nenhuma operação automática em segundo plano.
- `review` exige `op,id,fact,version,decision,reason`. Aprovar com checked na versão 0, revogar com withdraw na 1, invalidar por scope ou conflict em ambas. Sequência única, data e identidade funcional owner-access vinculada ao titular. Não há dupla revisão por pessoas distintas. Pausa bloqueia coletas e aprovações, permite retirar evidência. Revogação e invalidação são terminais. Vínculos ficam inelegíveis em cascata. Não se recupera a versão anterior automaticamente.
- [0011](migrations/0011.sql) acrescenta source_facts, source_reviews, source_attempts e cj_links com dois índices explícitos. Sem seed, backfill, exclusão ou reclassificação. Idempotência de sucesso pelo ID, conflitos recusados, deduplicação por origem lógica e bloqueio enquanto há referência vigente, mesmo retirada. Até 30 POST/min e 12 tentativas por ação em janela de 24 h, com limites menores para fontes externas. Em estado ambíguo conferir trilha antes de nova autorização. Sem repetição automática. [Validação](src/sources/registry.ts) recalcula esquema, identidade, digest SHA-256, hierarquia e vínculos ao livro de leituras. O digest detecta alterações acidentais e não autentica um administrador com escrita integral no D1.
- [Cofre](src/cj-auth.ts) mantém par vigente, rotação confirmada e titular. Sem emissão ou renovação pelos novos leitores. O VID só é guardado cifrado com AES-GCM, IV aleatório, chave existente do cofre e contexto distinto de token vinculado à leitura. O navegador e os agentes não recebem VID ou credencial.

## Ordem de autorização da CJ

1. **Não interferir na C4 programada pelo Dot.** O #19 descartava o VID. Uma leitura ali, se bem-sucedida, só fornece preço e peso durante o cache de 15 minutos. Não há vínculo retroativo nem segunda tentativa indicada. Expiração é N/D e não falha de autenticação.
2. Para uma futura leitura independente e expressamente autorizada, o opt-in `CJ_LINK_ENABLED=true` já deve estar presente no instante da nova C4. Permanecem os requisitos de cofre, `CJ_ROTATED`, `CJ_READ_ENABLED` e tetos C4 de 10 em `CJ_REQUEST_POINTS` e `CJ_DAILY_POINTS`. Vincular e revisar na mesma janela. Encerrar a permissão de leitura C4 depois da operação.
3. Estoque e frete começam desligados. Cada uso exige o vínculo habilitado, mesma data UTC, cache fresco, par vigente e a flag específica `CJ_STOCK_ENABLED` ou `CJ_FREIGHT_ENABLED` literalmente true. Para frete é obrigatório estoque CN positivo revisado. Sem dependência de deixar emissão ou leitura C4 abertas. O contrato requer `CJ_LOGISTICS_REQUEST_POINTS` igual a 10, `CJ_LOGISTICS_DAILY_POINTS` em 10 ou 20 e `CJ_TOTAL_DAILY_POINTS` em 20 ou 30. Valores ausentes bloqueiam. São limites técnicos, sem autorização de aumento. C4 e as duas leituras no mesmo dia exigiriam 30 pontos totais.
4. Uma tentativa por tipo logístico por dia UTC. A reserva atômica em supplier_reads precede a chamada, respeita intervalos, autenticação, concorrência e limite conjunto. Timeout ou falha mantêm pontos reservados. Não repetir em caso de falha. Desabilitar gates após cada teste. Em caso de interrupção comparar source_attempts e supplier_reads pelo UUID antes de decidir. Nunca inferir sucesso a partir do débito.

## Agentes e análise

| Rota existente | Projeção autorizada |
|---|---|
| ATLAS evidence por tema | Contexto cambial revisado e lacunas. Nenhuma demanda inferida. |
| MERCURY catalog:retrato | Retrato Shopify local sincronizado, contagem adicional de correspondências exatas de SKU se a variante estiver revisada. Identidade não confirmada. |
| TITAN supplier:C4 | Referências válidas de variante, estoque e faixa de frete, cada uma com sua unidade e validade. |
| APOLLO economics:cabos | Preço unitário USD + faixa de frete estimado no mesmo vínculo. Se houver câmbio elegível, centavos BRL = divisão inteira de (centavos USD × taxa escalada + 5000) por 10000, meio centavo para cima. |
| NEXUS | Seleção e ordem pelo compilador existente. Revisão humana antes de distribuir. Nenhuma ferramenta de coleta nova para o modelo. |

[Tools](src/agents/tools.ts) consultam o D1 em QA operacional. A Assistida revalida os dados atuais antes e depois da continuação. Mudança ou revogação impede promover o resultado e preserva o ledger. Sem recuperação de prosa histórica, preço manual ou estudo. O veredito das novas projeções parciais fica em sem_prova. Receita efetiva, custo entregue completo, tributos, taxas e devoluções ainda não estão comprovados. Não há cálculo de margem ou de contribuição. A calculadora manual continua isolada. Tetos existentes de US$ 0,15/dia e US$ 4,50/mês preservados. A reserva de US$ 0,22060 da Pesquisa supera o dia. Nenhuma flexibilização para viabilizá-la.

## Reprodução e reversão

Em checkout limpo com Node 24, Python 3 e dependências do lockfile, executar sem credenciais e sem estudo privado. Os três últimos comandos requerem Playwright Python e Chromium local indicado por CHROMIUM.

```sh
npm ci --no-audit --no-fund
WRANGLER_SEND_METRICS=false STUDY='' npm run check
python3 test/display.py
python3 test/sources-ui.py
python3 test/agents-ui.py
```

**Resultado local em 28/12/2026.** Typecheck e build aprovados. 161 testes de unidade e contrato mais 36 de integração aprovados, um estudo privado ignorado, nenhuma falha. As três suítes locais do Chromium 158 passaram em 390 e 1440 px. Provedores interceptados, sem homologação real.

- [Unidade e contratos](test/sources.test.ts) exercitam SSRF, origem falsa, datas, deduplicação, conflitos de decisão, ponto flutuante evitado, moedas, revisão, revogação durante o segundo turno, falha criptográfica, estoque zero, timeout, cota, ensaio transacional e reaplicação da 0011.
- [Worker HTTP e D1 local](test/access-http.mjs) usam sessões e JWT de laboratório, CSRF, pausa, concorrência e transporte interceptado. [Restauração](tools/restore_check.py) verifica 27 tabelas selecionadas em destino temporário, incluindo referências e revisão. cj_links vazio nesse backup, vínculo cifrado exercitado separadamente. Não comprova restauração de cofre remoto.
- [Navegador](test/sources-ui.py) com build real, API em memória e rede interceptada. Inclui revisão, revogação, câmbio e bloqueio logístico sem variante. As outras suítes cobrem painel, perfis, propostas, gates e estados vazios. CI padrão pública executa npm run check. Chromium é verificação local separada.

**Rollout futuro, apenas após liberação do Dot.** Conferir SHA, conta, hostname, isolamento D1, pausa e cron vazio. Fazer backup restrito, ensaiar restore com integridade e comparar contagens, ledger, versões e ponteiros. Aplicar somente 0011 sobre 0010 no QA autorizado, sem seed. Conferir ausência de registros novos. Publicar Worker e dist do mesmo SHA somente após aprovação. Em upload multipart definir Content-Type por arquivo, HTML text/html, JS application/javascript e CSS text/css. Não enviar assets como application/octet-stream. Validar MIME, autenticação negativa e positiva, telas vazias e ausência de chamadas antes de considerar qualquer gate.

**Rollback.** Pausar, fechar gates, preservar cofre, decisões, tabelas, pontos e histórico. Se necessário restaurar o artefato QA #19 anterior, com seus assets correspondentes, sem DROP ou restauração destrutiva. A versão anterior não exige revisão do cache CJ. Manter agentes pausados e aguardar expiração do cache antes de qualquer retomada autorizada. Reconciliar pendências da versão nova antes de reativá-la. Produção e permissões Shopify ficam fora desta entrega.
