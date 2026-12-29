# 08B e preparação 09B • Relatório de verificação

28/12/2026 · [Base #21](https://github.com/EduardoStuhr/dropAI/pull/21) em `9a2e7650f57ac1d64c53f14c699e74c010687f81`. O primeiro commit traz [marketing privado e correção de proveniência](EDITORIAL.md). O segundo separa a revisão de procedimentos da futura integração com pedidos.

## O que o titular pode conferir

Em Operações, abrir cada uma das dez etapas, conferir as evidências exigidas e o motivo de interrupção. Registrar a leitura do procedimento ou retirá-la. Em Pedidos, o atalho leva ao mesmo painel. A leitura registrada atesta apenas a revisão do texto. Quantidade, estado e valor de pedidos continuam N/D. A aplicação não solicita `read_orders`.

| Área | Evidência necessária | Bloqueio atual |
|---|---|---|
| Origem e cancelamento · NEXUS | Evento autenticado, item, sequência, captura, liberação de reserva e saldo | Sem origem de pedidos |
| Estoque · MERCURY | Mesma variante, depósito, saldo vigente e reserva | Retrato de catálogo insuficiente |
| Expedição e entrega · TITAN | Aceite, coleta e confirmação da transportadora | Estimativa de frete insuficiente |
| Atendimento e devolução · IRIS | Base de tratamento, canal autorizado, retorno, inspeção e destino | Sem acesso a clientes ou comunicação |
| Reembolso e conciliação · APOLLO | Captura, devoluções, saldo, taxas, repasse e conferência independente | Sem gateway ou livro de pedidos |
| Contingência · SENTINEL | Último evento íntegro, resolução, revisão humana | Sem retomada automática |

[Protocolo](src/operations/protocol.ts) e [API](src/operations/api.ts). O contexto operacional entregue aos seis perfis separa a lacuna de integração e a recomendação de cautela dos fatos das ferramentas permitidas. Não transforma leitura de checklist, material legado ou proposta em evidência. Filtros de objetivos recusam termos de ação e padrões pessoais conhecidos. Não garantem compreensão de toda linguagem livre. A barreira principal é a ausência de ferramentas e rotas para transações ou consulta de clientes. Não inserir dados pessoais.

## Contratos e limites

- `/api/procedures` exige QA, Access do titular e sessão Admin. GET retorna requisitos da edição 1 e até cinco registros recentes por etapa. Histórico completo preservado em D1. POST na mesma origem, JSON fechado com id UUID, edition, stage, version e decision. Somente review ou revoke. Repetição idêntica não duplica a gravação. Versão conflitante ou corpo divergente falha. Limite de 20 tentativas por minuto. Em pausa, retirada continua disponível. Incrementar a edição ao alterar requisitos para não reutilizar aceites.
- [Máquina de estados](src/operations/contract.ts) é um contrato puro testado fora do Worker. Não há ingestão de eventos, simulação no painel, persistência de pedidos ou chamada externa. Pressupõe um fluxo por pedido já autenticado, correlacionado e normalizado em centavos de BRL. Exige captura inicial positiva, sequência consecutiva e tempo não decrescente. Transição inválida retorna null.
- Reserva precede envio. Cancelamento só antes de expedir. Após envio, o retorno exige inspeção antes do reembolso. Estorno parcial ou integral fica limitado ao saldo capturado. Conciliação exige saldo coincidente e nenhum caso aberto. Cancelamento exige saldo zero para encerrar. Incidente interrompe a sequência. O contrato não resolve disputas, libera reservas ou recalcula impostos.
- Para uso futuro são indispensáveis autorização separada, finalidade e minimização de dados, contrato de origem autenticada, correlação, deduplicação persistente por pedido, conciliação independente, privacidade e contingência humana. Nenhum desses acessos foi solicitado. Não há autorização de venda, publicação ou gasto.

## Reprodução offline

Em checkout limpo com Node 24, instalar a partir do lockfile. Usar apenas banco descartável, sem arquivo privado, segredos ou sessão remota.

```sh
npm ci --no-audit --no-fund
WRANGLER_SEND_METRICS=false STUDY='' npm run check
```

Com Python 3, Playwright e Chromium locais, apontar CHROMIUM ao executável e rodar após o build.

```sh
export CHROMIUM=/caminho/para/chromium
python3 test/display.py
python3 test/sources-ui.py
python3 test/agents-ui.py
python3 test/atelier-ui.py
```

| Verificação local | Resultado observado |
|---|---|
| Node 24.24.0, typecheck e build | PASS |
| Unidade e contratos | 184 PASS, 1 SKIP do estudo privado |
| Integração HTTP, Worker e D1 local | 36 PASS, 0 FAIL. Total acumulado 220 PASS |
| [Fontes](test/sources.test.ts) e [agenda](test/editorial.test.ts) | Reprovação, substituição, expiração, retirada, dependência inválida, sem retorno a versão anterior, direitos, privacidade e novo consentimento |
| [Procedimentos](test/procedures.test.ts) e [Access](test/access-http.mjs) | Rejeição de campos indevidos, ações, permissões, concorrência, pausa, sequência e limites financeiros |
| Regressões | Dez perfis, plano e dependências, ledger, Shopify, CJ e BCB com contratos locais |
| [Restauração](tools/restore_check.py) | 32 tabelas selecionadas em destino temporário. Ensaio separado de rollback e reaplicação de 0014/0015 preservou o ledger e passou integridade e chaves estrangeiras |
| Chromium 158, 390 e 1440 px | Quatro scripts passaram. Agenda, roteiro, troca de estilo, novo consentimento, dez procedimentos, registro e retirada. Tráfego interceptado localmente. Sem homologação de QA |

O [workflow](.github/workflows/check.yml) executa instalação e check em runner padrão para repositório público. O navegador é uma verificação local separada. Os resultados comerciais continuam indisponíveis. Sem novas despesas ou chamadas de provedores.

## Implantação futura sob responsabilidade de Dot

1. Aguardar a janela independente do #19 e a homologação sequencial de #20 e #21. Confirmar SHA aprovado, isolamento D1 de QA, controles pausados, agendamento desligado e ausência de leituras comerciais habilitadas. Preservar tetos de US$ 0,15/dia e US$ 4,50/mês, permissões Shopify de leitura e limites C4.
2. Fazer backup restrito e ensaio de restauração local antes de qualquer alteração. Comparar integridade, contagens, ledger, decisões, ponteiros Shopify e estado do cofre sem exibir valores. Sobre 0013 aplicar apenas [0014](migrations/0014.sql) e [0015](migrations/0015.sql), nessa ordem. Conferir três tabelas novas vazias antes do primeiro uso.
3. Somente com autorização, instalar Worker e assets do mesmo SHA em QA. Em multipart da Cloudflare definir Content-Type por arquivo. HTML usa `text/html`, JavaScript usa `application/javascript`, CSS usa `text/css`. Evitar `application/octet-stream` para esses arquivos. Conferir os tipos servidos, acesso negativo e do titular, pausa, bloqueios de operação e ausência de tráfego comercial.
4. Para reverter, manter pausa e leituras desligadas, restaurar Worker e assets correspondentes ao #21 aprovado, preservar as três tabelas e a trilha sem DROP. A versão anterior desconhece as retiradas de briefing e a correção de fontes. Manter agentes e usos de evidências bloqueados até reconciliar dependências e validar novamente os bloqueios. Nenhum deploy, migração remota ou reversão foi executado neste trabalho.
