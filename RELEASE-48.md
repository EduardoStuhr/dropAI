# 48 · Painel oficial privado de pesquisa

30/12/2026 BRT · base `d8668a2f84a40fd01dc5d58ab161e08a19db380d`. Este documento é o procedimento de promoção pelo Dot após auditoria independente do SHA. O PR prepara a publicação. Não há evidência aqui de mudança em produção, migração remota, consulta real, aprovação de produto ou autorização para vender.

## Limite desta versão

Usar somente `src/official.ts`, Worker `dropai`, ambiente `production`, origem única `https://dropai.transjap-controle.workers.dev`. O ponto de entrada não exporta cron, não repassa chaves legadas de fornecedor, sandbox, Shopify ou modelo. A política de rotas oficiais do servidor permite apenas assets, sessão, estado, leitura do relatório, alteração de pausa e nível 1–2 e as duas leituras confirmadas separadamente. A interface reutiliza o painel, a calculadora manual, a auditoria, Configurações e Central de agentes. Ações do motor genérico, laboratório, webhook, alteração da agenda, escrita de catálogo, saldo, pedido, checkout, anúncio, recarga e pagamento ficam fora da lista. Não usar o arquivo raiz com cron ou o template QA.

O teto de IA continua US$ 0,15/dia e US$ 4,50/mês. Motor financeiro de IA inicializado em zero, chamadas permitidas zero. Nenhum envio à OpenAI. Os agentes usam regras locais sobre a recuperação real autorizada. ATLAS identifica domínios e menções, MERCURY cruza códigos citados, TITAN separa indícios de entrega e troca, APOLLO conserva aquisição e margem N/D, NEXUS registra lacunas sem selecionar, SENTINEL marca sem prova. A procedência é o índice, com horário, posição, domínio comercial .com.br filtrado, sinais permitidos e recibo. Não se retêm texto bruto, URLs completas, parâmetros, nomes privados ou links ativos. Não há validação independente de página, pesquisa geral autônoma, treinamento, execução paga ou promoção de leads. 10 fornecedores, 50 candidatos, 10 selecionados e 3 finalistas continuam metas sem comprovação.

## 1 · Acesso e isolamento antes de tocar no D1

- Dot confere SHA, CI, diff e permissões com Eduardo. Identificar conta certa, versão completa efetivamente ativa (prefixo informado 74876343), deployment, bundle de rollback com assets correspondentes, rotas, gatilhos e inventário de bindings por nome/tipo. Não obter valores. Não habilitar build/deploy automático. Comprovar que a conta, D1, Workers e Access comportam a operação sem cobrança incremental. Parar em qualquer mudança de plano, cartão, limite ou escopo.
- Conferir app Cloudflare Access dedicado exclusivamente ao host oficial, política owner-only, sessão curta, sem bypass ou conta de serviço. Manter o perímetro restrito durante toda a promoção. Exigir a asserção JWT no Worker com RS256, JWKS do team HTTPS, emissor, AUD único oficial, expiração, sujeito e e-mail exatos. Confrontar com a identidade autenticada e os registros privados do aplicativo oficial. Não copiar pins, sessão, configuração, segredos, export ou identidade do QA. Se não for possível verificar os pins independentemente, parar. Nunca enviar JWT, dados pessoais ou credenciais ao Git, logs ou chat.
- Conferir no Worker oficial os bindings abaixo. Valores sensíveis entram pelo cofre da Cloudflare, como Secret, apenas na versão oficial sob controle de publicação do Dot. Manter os segredos antigos intactos. Evitar alterações avulsas que publiquem uma versão intermediária. Manter o acesso restrito se não houver como preparar versão completa em segurança.

| Binding | Exigência |
|---|---|
| ADMIN_HASH | Secret oficial já existente, SHA-256 em 64 caracteres hexadecimais minúsculos. Confirmar vigência por sessão Admin. Não exibir ou redefinir. |
| PROD_ACCESS_TEAM_DOMAIN | Origem HTTPS do time oficial, sem caminho ou barra final. |
| PROD_ACCESS_AUD | AUD da aplicação oficial. Não usar o AUD de QA. |
| PROD_ACCESS_OWNER_SUB, PROD_ACCESS_OWNER_EMAIL | Dois Secrets separados, identidade confirmada no aplicativo oficial. Sem fallback mTLS ou confiança em header de e-mail. |
| PROD_TAVILY_API_KEY | Secret com chave dedicada ao sistema oficial, ainda sem uso, limite mensal 30 no provedor. A chave não deve estar vinculada a outro ambiente. Dispensável para publicar o painel com pesquisa bloqueada. |
| PROD_GUBO_CATALOG_KEY | Opcional. Secret exclusivamente live, escopo único catalogo:ler. Nunca a chave de teste nem o atalho de leitura com carteira/pedidos. |

O cache de JWKS não armazena tokens. A sessão Admin inclui host, aplicação, marcador de banco e identidade no vínculo. A troca de aplicativo invalida a sessão antiga. Verificar o JWT também em assets. A política de identidade não amplia as permissões de negócio.

## 2 · Backup privado, pré-validação e ensaio

Procedimento futuro em checkout isolado do SHA auditado, com Node 24, Python 3.11+ e SQLite moderno com JSON1. Os comandos remotos são para o operador autorizado após a auditoria. Usar shell Bash sem rastreamento e volume privado criptografado, fora de compartilhamento. Recusar arquivos antigos. Definir no ambiente privado os IDs D1 verificados independentemente pela Cloudflare como D1_PROD_ID e D1_QA_ID, nunca valores de segredo. O primeiro deve corresponder à impressão do ID oficial informado pelo Dot. O segundo é usado somente para proibir colisão.

```bash
set -euo pipefail
umask 077
export WRANGLER_SEND_METRICS=false STUDY=''
npm ci --no-audit --no-fund
npm run check
mkdir -m 700 private
python3 -B tools/official_release.py config
python3 -B tools/official_release.py check
cfg=wrangler.official.private.toml
wr=./node_modules/.bin/wrangler
"$wr" d1 info dropai --config "$cfg"
"$wr" deployments list --config "$cfg"
```

Verificar D1 binding DB, nome remoto `dropai` e ID exato no Worker e no resultado. O nome remoto é uma pré-condição a verificar. Se divergir, parar para corrigir o template sob revisão. A impressão local impede troca acidental de ID. O marcador do banco identifica o destino esperado, não constitui prova criptográfica da origem de um backup. Não importar nem clonar bancos entre ambientes.

Congelar entradas e escritas, incluindo agendamentos anteriores, antes de capturar os dois exports. Confirmar janela de manutenção e ausência de operações em andamento. Não deixar o Worker anterior escrever durante a conferência. Se houver webhook ativo ou se a janela não puder ser garantida, interromper. Guardar bookmark e backup com acesso restrito, sem anexar ao PR.

```bash
"$wr" d1 time-travel info dropai --config "$cfg" > private/bookmark.txt
"$wr" d1 export dropai --remote --config "$cfg" --output private/before.sql
chmod 600 private/before.sql
sha256sum private/before.sql > private/before.sha256
python3 -B tools/official_release.py plan private/before.sql
sha256sum private/official-v1.sql > private/plan.sha256
```

Conferir bookmark utilizável e export completo. O utilitário restaura o export em memória, confere integridade, chaves estrangeiras e definição das tabelas, índices e gatilhos. Aceita as sete tabelas da 0001 com índices originais ou o esquema final completo com marcador correspondente. Ignora a tabela interna _cf_KV, que pode não ser exportada. Não cria, altera nem depende dela. Esquema parcial, coluna inesperada, outro marcador, resíduos QA, controle inválido ou orçamento ativo bloqueiam a operação. Uma divergência exige nova auditoria do esquema, sem apagar dados nem marcar migrações como aplicadas à força.

O SQL compilado usa 0001–0016. A declaração final de tasks deriva do SQLite após aplicar a 0010 em memória, incorporando input_policy à criação da 0002. Assim a aplicação dupla não repete ALTER TABLE. Preserva o valor NULL de proveniência antiga, sem seed comercial. Mantém sessões, auditoria, quota, atividade, eventos, aprovações, locks, acervo e recibos. Ajusta apenas paused=true, scheduled=false e level=1 no controle preservando outros campos. Insere marcador de versão do banco por último. Compara toda a estrutura resultante com a execução canônica e repete o plano em memória. Não executar d1 migrations apply junto com esse baseline. Para a próxima migração partir do esquema verificado e do marcador release/official/v1, sem reaplicar 0010 pelo rastreador padrão.

## 3 · Aplicação e promoção pelo Dot

Somente após conferir o ensaio e congelamento. Se qualquer passo falhar, não seguir ou repetir importação às cegas. O segundo export deve preceder qualquer login ou tráfego de aplicação.

```bash
python3 -B tools/official_release.py check
sha256sum -c private/before.sha256
sha256sum -c private/plan.sha256
"$wr" d1 execute dropai --remote --config "$cfg" --file private/official-v1.sql
"$wr" d1 export dropai --remote --config "$cfg" --output private/after.sql
chmod 600 private/after.sql
python3 -B tools/official_release.py verify private/after.sql
```

Critérios obrigatórios incluem 37 tabelas da aplicação, 10 operadores, motor zerado, integridade OK, nenhuma violação de FK, nenhum novo pedido/tarefa/lançamento e controle pausado nível 1 sem agenda. A comparação local dos dois exports valida as linhas legadas fora do controle. Conferir separadamente que os demais campos de controle foram preservados. Se a aplicação foi interrompida ou o export não corresponde, manter a janela fechada.

Antes de publicar, conferir o mapeamento de secrets e o diff de bindings no ambiente privado. Nenhum arquivo em private/ ou configuração privada pode entrar nos assets. Somente dist. O template usa keep_vars, workers.dev, previews OFF, assets run_worker_first, crons vazios e portas externas OFF. A guarda de produção repassa apenas os bindings explicitamente necessários. Não usar o root wrangler.toml.

```bash
python3 -B tools/official_release.py check
"$wr" deploy --config "$cfg" --keep-vars
"$wr" deployments list --config "$cfg"
```

Conferir versão/deployment final, bindings, DNS, 100% de tráfego no Worker correto, gatilhos vazios, previews OFF, cache privado, index em text/html, JS em application/javascript ou text/javascript e CSS em text/css. Não enviar octet-stream. Validar anônimo bloqueado no perímetro, JWT ausente/inválido, outro AUD, sessão ausente/expirada e CSRF recusados. Confirmar login oficial com Access + Admin, painel e Central de agentes, pausa, agenda OFF, logs saneados e controles de operações indisponíveis. Não enviar chamadas de provedor para testar autenticação.

## 4 · Recuperação manual e conciliação

1. Conferir Researcher, PAYG OFF, sem cartão, sem recarga, crédito gratuito, limite de 30/mês confirmado no provedor e nenhum outro consumidor. A aplicação não lê faturamento e não consegue garantir o estado da conta sozinha. Se não houver comprovação, manter OFF. Em janela oficial separada, configurar no Worker PROD_TAVILY_ACCOUNT_ATTESTATION=RESEARCHER_PAYG_OFF_NO_CARD_FREE_CREDIT, PROD_TAVILY_RESEARCHER_CHECKED_AT no instante UTC da confirmação em YYYY-MM-DDTHH:mm:ssZ e PROD_TAVILY_ENABLED=true. PROD_TAVILY_KEY_CAP=30 permanece fixo. Conferência expira em 30 minutos.
2. Em Configurações selecionar nível 2. Retomar pesquisa na Central de agentes. Confirmar uma única busca nacional. O servidor define a consulta e o endpoint. Basic, auto_parameters=false, include_usage=true, até dez resultados, 64 KiB, 8 segundos, sem redirect, página seguinte, retry, fallback ou modelo. A reserva D1 é única durante toda a vida do banco, inclusive em concorrência ou troca de chave. Uma tentativa de um crédito, não uma liberação de 30 consultas.
3. Repausar imediatamente e desligar a flag. Conciliar horário, request_id e usage.credits=1 com o painel do provedor. Se faltar recibo, houver timeout, divergência ou erro de gravação, reportar N/D ou divergência e preservar reserva. Não repetir nem apagar. Sem novas tentativas após expiração das observações em 24h. Registrar apenas contagens, uso e estado no relatório. Resultado vazio não comprova inexistência.
4. A Gubo é independente. A ativação comercial exige condições do titular inclusive saldo real e dados fiscais. Não ativar, recarregar ou cadastrar nada para esta entrega. Se já ativa e comprovadamente sem cobrança de leitura, somente com PROD_GUBO_READ_CONFIRMED=LIVE_CATALOG_ONLY_ZERO_COST e PROD_GUBO_CATALOG_ENABLED=true, confirmação própria e chave mínima. Uma reserva exclusiva, GET /conexao e uma página GET /catalogo/variantes?limite=10. Exige Gubo-Modo producao, vínculo ativo, pagamento manual e somente catalogo:ler. Não lê carteira, pedido, vínculo, frete ou dados de cliente. Descarta campos excedentes. Validade de cinco minutos. Disponibilidade indicada e referência por SKU não confirmam estoque físico, custo entregue ou margem. Sem reaproveitar sandbox.
5. Retornar a nível 1, pausa e portas OFF, conferir ausência de agenda e ledger de IA inalterado. Proibir novas operações até nova decisão. Não deixar as flags habilitadas no arquivo versionado.

## 5 · Reversão e evidências

- Manter Access restrito. Pausar e desligar os dois conectores. Interromper tráfego em caso de problema de autorização. Usar a versão completa anterior registrada no início e respectivos assets e bindings pelo histórico de deployments da Cloudflare. Verificar compatibilidade com o esquema aditivo e não reativar cron/webhooks durante rollback. Se não houver versão segura manter bloqueado.
- Preservar D1 estendido por padrão. Não usar DROP. Em incidente de integridade, restringir acessos, capturar o estado atual, comparar gravações desde o bookmark e avaliar perda. Time Travel apenas por decisão explícita de recuperação do titular e após reconciliação. Nunca restaurar sobre reserva, recibo ou operação posterior para liberar nova tentativa. Sem prova de conciliação manter toda saída desligada.
- Evidências locais em test/official-release.py, test/official.test.ts e test/official-http.mjs. Testes com chaves efêmeras, JWT sintético, Miniflare e D1 descartável. Rede comercial interceptada. O teste de interface em test/variant-ui.test.ts usa Chrome na CI. O resultado remoto oficial permanece pendente até o Dot executar o procedimento.

Referências oficiais consultadas em 30/12/2026 · [Access JWT](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) · [configuração](https://developers.cloudflare.com/workers/wrangler/configuration/) · [D1](https://developers.cloudflare.com/d1/wrangler-commands/) · [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) · [Tavily Search](https://docs.tavily.com/documentation/api-reference/endpoint/search) · [Gubo autenticação](https://gubo.com.br/docs-api/autenticacao) · [produção](https://gubo.com.br/docs-api/producao) · [conexão](https://gubo.com.br/docs-api/conexao) · [catálogo](https://gubo.com.br/docs-api/catalogo).
