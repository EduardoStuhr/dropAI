# 009A · Central de simulação empresarial

Versão `DEMO-009A.1` sobre o PR #7, pai `426aacdf5e905cdb689a4c3dd4a670664855829e`. O módulo é um laboratório determinístico com 35 roteiros fechados e avanço manual. Usa dois projetos fictícios, uma variante, um fornecedor e até dois pedidos por roteiro. O catálogo, o atendimento e os valores não têm correspondência com pessoas, lojas ou ofertas reais. O escopo termina na simulação.

## Executar e revisar

Use checkout limpo, Node 24 e Python 3 com SQLite. A suíte cria o próprio D1 Miniflare descartável, executa as migrações em ordem e usa contas e respostas sintéticas. Não forneça arquivos de estudo ou variáveis privadas.

```sh
npm ci --no-audit --no-fund
STUDY='' WRANGLER_SEND_METRICS=false npm run check
node tools/preview.mjs /tmp/dropAI-009A.html --sim
node --experimental-strip-types tools/sim-report.mjs /tmp/relatorios-009A
```

Use um destino novo para cada lote. O gerador local escreve 35 JSON e um CSV de conferência em centavos. Na corrida escolhe A primeiro. Os arquivos não entram no repositório.

Abra o HTML no navegador. Escolha **Entrega completa**, inicie e avance dez vezes. Pause e retome para testar o relógio. Em **Financeiro** confira a captura de R$ 50,00 e o caixa de R$ 19,30. No cenário **Devolução integral** compare o caixa de −R$ 32,20 ao resultado de −R$ 14,20. Em **Agentes**, abra IRIS para conferir o chamado. Em **Auditoria**, expanda eventos. Use **Relatório DEMO** para baixar JSON da execução em memória. Reiniciar aloca outra execução. Fechar ou recarregar a prévia apaga apenas sua memória. O HTML traz CSS, SVG original e código local, com CSP bloqueando conexões e envio de formulários.

No painel autenticado, abra **Central de simulação** ou `#simulacao` em ambiente local já preparado com as migrações até 0007. O painel salva no D1 local por meio do Worker. A prévia não usa conta e representa o titular fictício. Para testar a interface, após o build, use Python com Playwright e Chromium locais. Pode-se definir CHROMIUM para um executável já instalado.

```sh
PREVIEW_DIR=/tmp/capturas-009A python test/simulation.py /tmp/dropAI-009A.html
```

O teste intercepta requisições, verifica foco via Tab, redução de movimento configurada, largura do documento, selo, filtros, visões, corrida com B, pausa, retomada, nova execução, histórico, ausência de pedidos, download e casos de falha. A parte integrada serve o build com respostas interceptadas para login, leitura, erro e decisão bloqueada. O navegador não usa credenciais reais. A integração HTTP com banco é exercitada separadamente. As capturas são da prévia em memória, em 390 e 1440 px. O ensaio também verifica 768 e 1024 px. Não é certificação completa de acessibilidade.

## Persistência e isolamento

- `src/sim/fixtures.ts` define projetos, limites, valores, passos e perfis. Os IDs de entidades são DEMO e só têm significado dentro de projeto e execução. Projetos DEMO-LAB e DEMO-ENSAIO separam os dados e compartilham o controle de acesso do painel. Não são contas multiempresa.
- `GET /api/sim?project=DEMO-LAB` lista históricos. Acrescente `&run=DEMO-RUN-001` para obter a execução e rejeições. O mesmo caminho com POST aceita apenas início ou o próximo comando fechado. Início usa op=start, project, run, scenario e version. Os demais usam project, run, version, expected e packet com key, source, order, kind, amount e attempt. O servidor reconstrói as opções válidas e compara inclusive nomes dos campos. Os eventos registram sequência, dia/hora lógica, responsável fictício, status e próxima janela.
- A sessão e a origem seguem o Worker anterior. Visualizador lê. Admin inicia e controla. Reposição por extravio e estorno de disputa exigem o gate de titular herdado. Identidade e certificado são simulados nos testes. Nenhum token, texto livre, contato ou payload enviado por usuário vai para o histórico. Não há permissão de publicação, envio ou acionamento de terceiros. O controle global é lido na própria gravação.
- `migrations/0007.sql` só adiciona objetos DEMO. `demo_runs` tem chave (project, run), seq e JSON com pedidos, estoque, relógio, eventos, razão, tarefas e chamados. Um UPDATE condicionado à sequência anterior dispara a inserção em `demo_events` e `demo_lines`. A falha de qualquer parte aborta a instrução inteira. `demo_rejections` guarda apenas motivos controlados para tentativas recusadas em execuções existentes. Acesso sem sessão, origem inválida e execução desconhecida falham antes dessa trilha. Não há gravação nas tabelas de comércio, tarefas ou memória compartilhada.
- Repetir o envelope completo retorna o estado vigente. Uma repetição prevista no roteiro tem nova sequência e mesma chave interna, registra Duplicado sem repetir efeito. Uma transição recusada consome o passo do roteiro e preserva pedidos, caixa e estoque. Envelope divergente ou sequência ultrapassada falha sem avançar. Em conflito, atualize o histórico antes de tentar a próxima opção. A corrida usa uma única atualização vencedora. A outra precisa reler e recebe alerta de saldo insuficiente.
- Máximo de 80 execuções por projeto, 64 eventos por execução, 16 comandos de pausa/retomada, 32 rejeições HTTP, 640 tarefas, 512 linhas, 64 chamados e snapshot abaixo de 500 mil caracteres. Sem expurgo automático. A pausa não avança o relógio. Cada passo normal avança 1 h, trânsito 24 h e atraso 48 h. Reserva vence em 12 h no evento de expiração. Falhas temporárias avançam até a janela de 2 h e depois 4 h. A terceira falha encerra tentativas, libera a reserva e mantém o caso para revisão. Nada é executado em segundo plano.
- NEXUS encadeia as tarefas, ATLAS define hipótese, PIXEL e VISION propõem ilustração e enquadramento. MERCURY registra inventário, TITAN fornecedor e rota, ORION etapa, APOLLO saldo, IRIS chamados e SENTINEL anomalias. Cada saída local aponta para evento, versão e dependência anterior. O fluxo completo reúne os dez. Uma suspeita fictícia não classifica fraude real.

## Roteiros executáveis

Os nomes abaixo omitem o prefixo DEMO-. A definição ordenada está em `src/sim/fixtures.ts`.

| Grupo | IDs | Resultado a observar |
| --- | --- | --- |
| Fluxo | OK, FULL, ZERO | Entrega com chamado, duas unidades e nenhum pedido |
| Pagamento | DECLINE, CAPTURE, PENDING, INVALID, AMOUNT | Recusa, captura repetida, timeout, resposta inválida e divergência de 1 centavo |
| Inventário | EMPTY, RACE, EXPIRE | Saldo insuficiente, última unidade e liberação por vencimento |
| Fornecedor | SUPPLIER, PRICE, SHORT, TIMEOUT, DLQ | Recusa, preço diferente, falta, nova tentativa e falha terminal |
| Entrega | DELAY, LOST, REPLACE, WRONG, INCOMPLETE, DAMAGE | Atraso com tentativa frustrada, perda, reposição, item incorreto, remessa parcial e avaria |
| Cancelamento | VOID, CANCEL, RECALL | Antes da captura, após separação e em trânsito |
| Retorno e saldo | RETURN, PART, REPLAY, DISPUTE, LIMIT | Retorno integral, compensação parcial, duplicata, disputa após parcial e excesso bloqueado |
| Integridade | EVENT, STOP, RECOVER, ORDER, ALERT | Despacho repetido, interrupção de TITAN, falha parcial, evento fora de ordem e alerta sintético |

O fluxo usual passa por criação, espera, captura, reserva, confirmação, separação, expedição, trânsito e entrega. Pagamento, entrega e inventário mantêm estados próprios. Cancelamento em trânsito requer retorno físico. Só recebimento seguido de inspeção favorável repõe estoque. A baixa por dano não o recompõe. Unidades iniciais equivalem à soma de disponíveis, reservadas, comprometidas, despachadas ainda fora, em inspeção e perdidas. Retornos aptos são acumuladores, sem segunda contagem. Disputa bloqueia reembolso e seu estorno usa só o saldo remanescente.

`complete` marca fim de roteiro. O campo `pending` sinaliza saldo sem entrega, remessa incompleta e disputa em aberto. RACE termina após a reserva, AMOUNT na captura corrigida e DLQ com captura pendente de análise. INCOMPLETE simula perda de uma unidade e compensação parcial de valor fixo. Não há liquidação automática ou promessa de compensação.

## APOLLO e conferência

BRL em centavos inteiros, percentuais em pontos-base e meia unidade arredondada para cima na base positiva. Em cada captura a receita reconhecida é quantidade × 5000 menos desconto de 500 mais frete cobrado de 500. Captura é entrada de caixa, separada da receita. Taxa de 300 pontos-base e processamento de 120 não são recuperados. O tributo hipotético de 600 pontos-base é recalculado sobre o saldo após cada estorno e só a diferença é lançada. Reembolso parcial é 1500. Cada despacho consome 1800 por unidade mais 700 de frete. Receber retorno custa 450. Perda reclassifica custo já lançado. Inspeção favorável recupera 1800 de ativo por unidade sem entrada de caixa.

Com caixa inicial zero, resultado simulado equivale a caixa mais ativo recuperado. A conservação é por pedido e execução completa até cada passo. O recorte por dia pode conter só uma reversão. A categoria filtra linhas, os indicadores seguem o pedido e o dia. Não há previsão de lucro real. Prazos de liquidação, custos fixos, regras fiscais, cobertura de seguro e condições reais são desconhecidos e ficam fora do modelo.

`test/simulator.test.ts` guarda 35 vetores esperados independentes, confere uma segunda fórmula de caixa por passo, conservação, perfis, replays e adulterações. `test/sim-http.mjs` usa o Worker local, compara os espelhos com o estado, confere ausência de chamadas pelo contador de fetch interceptado e compara as tabelas anteriores. Um gatilho exclusivo de teste aborta o lançamento de frete após a aquisição. O ensaio compara o estado antes e depois, recria o Miniflare usando o mesmo armazenamento, recupera também um retry pendente e repete o despacho sem duplicação. O teste de corrida dispara duas requisições simultâneas. A prévia reproduz a escolha em sequência.

`tools/restore_check.py` usa backup SQLite somente leitura da origem local e restauração em arquivo temporário, verifica integridade, chaves estrangeiras, contagem e conteúdo de 20 tabelas selecionadas. Não contém cópia de ambiente remoto.

## Reversão

Antes de integrar, basta manter o PR sem merge. Se for necessário reverter o código posteriormente, use PR separado revertendo a mudança de painel, Worker e testes. Preserve a migração aplicada no histórico, as quatro tabelas e a trilha existente. Não execute DROP, limpeza, migração remota ou restauração em produção. A versão de fixture deve ser mantida para ler o histórico antes de qualquer evolução incompatível.
