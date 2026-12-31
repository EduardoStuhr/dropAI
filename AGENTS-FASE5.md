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

# Fase 5 · Ativação dos agentes no QA (decisão do titular, 31/12/2026 14:24)

Somente QA (`dropai-qa`). Produção `dropai` continua sem cron e sem estas flags. Código: `src/agents/activation.ts`. Esquema: `tools/qa-agent-activation.sql`, criado só no QA na primeira execução (fora de `migrations/`, porque o plano de release oficial exige exatamente 0001–0018).

## 1 · Rotina diária

- Cron novo no QA: `0 10 * * *` (07:00 BRT), ao lado do `0 */6 * * *` da conferência C7, que continua.
- O ciclo roda uma vez por dia BRT (`agent_runs`), executa as rotinas dos agentes sobre dados sanitizados e abre pedidos de aprovação. Ações externas nunca são executadas pelo ciclo.
- A pausa do motor legado não bloqueia esta rotina; ela tem flag própria `QA_AGENT_ROUTINES_ENABLED`.
- O titular pode rodar o ciclo manualmente no painel "Ativação dos agentes · QA".

## 2 · Gasto de IA

- Teto do titular: R$ 20 por mês.
- Câmbio conservador: R$ 6,50 por US$ 1. R$ 20 / 6,50 = US$ 3,0769, arredondado para baixo para **US$ 3,00 por mês**.
- Teto diário: US$ 3,00 / 31 = **US$ 0,09 por dia**.
- O gasto soma o livro novo `agent_ai_ledger` e o livro existente `ledger`. A reserva é gravada antes da chamada; sem uso confirmado, a reserva conta como gasto.
- No teto, ou se a IA falhar, o ciclo segue com rascunhos sem IA. No teto, entra o alerta `IA_TETO`.
- No máximo uma chamada por ciclo, até 300 tokens de saída, modelo `gpt-6-luna`, sem busca na web.

## 3 · Execução após aprovação

- Só no QA, só depois de o titular aprovar aquele pedido no painel, e só uma vez.
- MERCURY · `escrever_shopify`: grava em `agent_shop_sim` (Shopify simulada). O app atual só tem `read_products`, `read_inventory` e `read_locations`.
- IRIS · `enviar_mensagem_cliente`: grava em `agent_reply_sim` (canal simulado). Não existe canal de resposta a clientes configurado.
- Outras ações aprovadas (por exemplo compra C7 do TITAN) continuam sem execução automática.
- Pedido pendente expira em 24 horas.

Para ligar a escrita real depois: app Shopify dedicado e novo com `write_products` (e `read_products`), credenciais gravadas só no `dropai-qa`, e autorização do titular. Para resposta real ao cliente: canal definido pelo titular; se for e-mail, domínio de envio no Cloudflare Email Service.

## 4 · E-mail

- O ciclo grava o relatório diário e os alertas em `agent_outbox`, sempre para `eduardostuhr22@gmail.com`.
- O envio só acontece com `QA_AGENT_EMAIL_ENABLED=true`, binding `EMAIL` e `QA_AGENT_EMAIL_FROM`.
- Situação: a conta está em modo `verified_only`, não há endereço de destino verificado e nenhum domínio tem Email Sending ativado. Por isso o envio fica desligado e os e-mails ficam guardados como `bloqueado_configuracao`.

## Flags do QA

`QA_AGENT_ROUTINES_ENABLED`, `QA_AGENT_AI_ENABLED`, `QA_AGENT_EXECUTION_ENABLED`, `QA_AGENT_EMAIL_ENABLED`, `QA_AGENT_EMAIL_FROM`. Todas só têm efeito com `AGENT_ENV=qa` e `QA_ACCESS_AUTH_ENABLED=true`.
