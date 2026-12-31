# Fase 8 · Sistema DROP-AI

Esta alteração não publica Worker, não aplica migração remota e não habilita produção.

## Dados e recuperação

- APOLLO no QA identifica os cálculos como estimativas. Frete vazio ou inválido, ou mensalidade Shopify inválida, bloqueia a exibição do resultado e mostra N/D.
- Se o D1 não devolver o mapa C7, logística e TITAN ficam indisponíveis. O painel não substitui esses dados pelo cadastro inicial.
- O painel dos agentes separa lista vazia de falha de leitura. As aprovações geradas pelo ciclo são identificadas como simulação.
- Se o gasto de IA não puder ser lido, a IA não é chamada. A reserva confere os tetos diário e mensal na mesma instrução SQL que a grava. Erro HTTP 5xx conserva a reserva.
- Um ciclo diário que falhar fica registrado como `falhou`. Não há repetição automática no mesmo dia: conferir auditoria, gastos e caixa de saída.
- A caixa de saída reserva cada e-mail antes de enviar. Um envio com erro fica `incerto` e não é repetido automaticamente. Conferir o destino antes de reenviar. Linhas em `enviando` após interrupção também exigem conferência manual.
- Conflitos concorrentes na gravação da auditoria tentam novamente, dentro de um limite.
- `tools/restore_check.py` inclui as sete tabelas dos agentes quando elas existem e recusa esquema parcial ou tabela desconhecida.

## Atualização incremental da produção

A produção está em 0001–0016. `tools/official_release.py` aceita somente o esquema inicial da 0001 ou o esquema final, sem as tabelas dos agentes. Não usar esse plano antigo sobre a produção atual.

Use exports privados, com permissão 600, capturados com a produção pausada e escritas suspensas:

```bash
python3 -B tools/official_incremental.py plan private/before.sql private/incremental.sql
# Com --agents, inclui também tools/qa-agent-activation.sql, somente com as tabelas vazias.
python3 -B tools/official_incremental.py verify-upgrade private/before.sql private/after.sql
```

O comando apenas ensaia e grava um arquivo local. Aplicar o SQL e publicar o Worker exige aprovação explícita do titular. Usar `src/official.ts` e `wrangler.official.toml`, preservando todos os bindings atuais, inclusive ASSETS e segredos. Não copiar variáveis do QA. A produção continua sem cron.

Os painéis de logística e agentes e as estimativas APOLLO continuam exclusivos do QA. Publicar esta versão na produção acrescenta a calculadora manual por SKU e mantém pedidos, receita e lucro em N/D.

## Testes

`node --experimental-strip-types --test test/phase8-system.test.ts` e `npm run check`.
