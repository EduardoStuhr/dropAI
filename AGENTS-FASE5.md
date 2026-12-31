# Fase 5 · Agentes de IA (QA/simulação)

Avanço técnico offline. Nenhum modelo de IA é chamado, nenhuma escrita na Shopify, nenhuma compra, pagamento, reembolso, mensagem, publicação ou gasto. Cron de produção continua vazio. Nada foi implantado.

## O que este código cobre

Arquivo principal: `src/agents/governance.ts`. Testes: `test/governance.test.ts`.

- **5.1 · Papéis e permissões.** `roleMatrix` lista os dez agentes (NEXUS, ATLAS, MERCURY, TITAN, APOLLO, ORION, PIXEL, VISION, IRIS, SENTINEL) com área, missão, ferramentas de leitura já existentes, rascunhos permitidos e ações externas que cada um pode apenas pedir. `decide` devolve `permitido_local`, `aguardando_aprovacao` ou `bloqueado`. Nenhum agente executa efeito externo nem aprova. Ações proibidas para todos: aprovar pedido, alterar permissão, estoque próprio, produto personalizado, vestuário.
- **Travas.** Pedido ou passagem com e-mail, CPF, telefone, CEP ou segredo é bloqueado. Pausa global bloqueia rascunhos e pedidos novos.
- **Passagens de tarefa.** `handoffs` define quem passa o quê para quem; `checkHandoff` recusa passagem fora do mapa, para si mesmo, com ciclo ou com dado pessoal.
- **Aprovação do titular.** `createApprovalQueue`: ação externa vira pedido pendente, sem duplicar pedido igual. Só `titular` decide; NEXUS e o próprio agente são recusados. Pedido sem decisão expira em 24 horas. Mesmo aprovado, `executed` continua `false`: este código não executa nada.
- **5.14 · Auditoria.** `createAuditLog` grava cada decisão em cadeia de hashes; `verifyAuditLog` detecta alteração ou remoção; `sentinelAudit` confere a cadeia, ações liberadas indevidamente, dado pessoal no registro e aprovações decididas sem o titular. O hash é FNV-1a de 64 bits: detecta alteração simples, não é assinatura criptográfica.
- **5.2 a 5.13 · Simulações por agente.** Triagem de produtos com as regras (sem vestuário, sem personalizado, só dropshipping), monitoramento de concorrentes por observações datadas, fornecedor e estoque C7 (alertas `C7_SEM_ESTOQUE`, `C7_PARSE`, `C7_CUSTO_SUBIU`), preços e margens pela calculadora APOLLO com NF de 4%, rascunho de cadastro sem escrita, briefing PIXEL e roteiro VISION sem gerar mídia, campanha ORION orgânica com orçamento zero e revisão de alegações, rascunho IRIS com escalonamento de reembolso, devolução, cancelamento, atraso e privacidade, logística TITAN com a fase 4, financeiro APOLLO.
- **5.16 a 5.19 · Rotinas.** `dailyRoutines` propõe nove rotinas diárias entre 07:00 e 10:00 BRT, todas desligadas. `simulateDay` roda o ciclo inteiro sem comando manual, gera rascunhos, abre os pedidos de aprovação, audita e monta o relatório diário do PR #62. Com pausa, não gera nada.
- **Painel.** Operações no QA mostra "Agentes de IA · QA" com papéis, passagens, rotinas e o resultado da simulação. Só aparece depois de um deploy do QA.

## O que não está provado

Execução real agendada, chamadas reais de IA pelos agentes, pesquisa automática na internet, geração real de imagem ou vídeo, publicação, atendimento real a clientes, compra real no C7 e qualquer efeito externo.

## Dependências do titular

Ligar rotinas/cron, liberar gasto de IA, autorizar escrita na Shopify, compra e pagamento no C7, mensagens a clientes, geração paga de mídia e publicação. Ver o resumo da fase 5.
