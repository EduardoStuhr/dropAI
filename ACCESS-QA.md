# 05B.2 • Cloudflare Access exclusivo do QA

28/12/2026 · [PR dependente #10](https://github.com/EduardoStuhr/dropAI/pull/10) · [base exata](https://github.com/EduardoStuhr/dropAI/commit/e72efb0a8b54c8b9c87cdbac268c3e406fbe699e)

**Estado da entrega.** Código para revisão e ensaio local. Nenhuma conta, política, credencial, publicação, fatura ou base remota foi alterada. A identidade real, o encaminhamento do cabeçalho pela borda, a elegibilidade Free e a separação física dos bancos ainda precisam de prova no ambiente autorizado. O roteiro abaixo descreve uma janela futura, separada da entrega de código.

## 1. Identidade e escopo

1. O proprietário deve confirmar se Zero Trust está disponível sem nova contratação. A [documentação de configuração](https://developers.cloudflare.com/cloudflare-one/setup/) informa que até o Free pode exigir dados de pagamento. **Parar diante de pedido de cartão, seleção/contratação de plano, pagamento ou mudança de conta.** Não aceitar uma alternativa paga ou cadastrar dados financeiros. Se já houver organização habilitada, identificar o domínio de equipe dela.
2. Usar somente a [aplicação self-hosted por hostname](https://developers.cloudflare.com/workers/configuration/cloudflare-access/#protect-a-specific-hostname-custom-domain-or-path) em Zero Trust → Access → Applications. Conferir no cadastro do Worker o host exato de dropai-qa em workers.dev, sem wildcard, caminho parcial, domínio próprio, preview ou rota alternativa. Cobrir a raiz e todos os caminhos. Não aplicar política na conta inteira, nos demais Workers ou em zonas. Não criar bypass. Permitir exclusivamente o e-mail verificado do titular pelo provedor confiável, preferencialmente com MFA. Recusar identidades de serviço e qualquer outro usuário. Confirmar com uma sessão privada sem login que a borda exige Access antes do painel.
3. Copiar o AUD da aplicação QA e o domínio da equipe apenas para o armazenamento de configuração protegido. O titular entra pela página oficial de Access. Um administrador autorizado confere o usuário e seu ID na organização Zero Trust, por conta própria, antes de fixar o par de identidade. A [documentação do token de aplicação](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/) descreve sub como ID do usuário e user_uuid no serviço de identidade. Conferir o ID e o e-mail no registro do usuário autenticado, no contexto da mesma organização. O cadastro em Access pode acontecer na borda mesmo enquanto o Worker recusa por falta dos valores fixados. Se o ID não puder ser associado com segurança, parar. Sem descoberta automática a partir do primeiro acesso, decodificador externo, token copiado, cookie em terminal, logs ou envio de dados ao chat.
4. A remoção e reinclusão de um usuário pode alterar seu ID. Exigir nova conferência independente e invalidar as sessões anteriores em caso de troca. Não aceitar o e-mail como substituto do ID.

### Bindings do Worker QA

| Nome | Valor ou requisito |
|---|---|
| AGENT_ENV | Texto `qa` |
| QA_ACCESS_AUTH_ENABLED | Texto `true` na configuração separada. Ausente ou texto `false` conserva o modo original. Outro valor falha fechado |
| QA_ACCESS_HOSTNAME | Host exato, somente o nome em minúsculas no formato `dropai-qa.<subdomínio-da-conta>.workers.dev`, sem esquema ou caminho |
| ACCESS_TEAM_DOMAIN | Origem exata `https://<equipe>.cloudflareaccess.com`, um único rótulo DNS, sem barra final, porta, usuário, query, fragmento ou redirect |
| ACCESS_AUD | AUD exclusivo da aplicação, 64 caracteres hexadecimais minúsculos |
| ACCESS_OWNER_SUB | ID estável exato do titular na organização, até 128 caracteres |
| ACCESS_OWNER_EMAIL | E-mail exato verificado pelo IdP, sem alterar caixa nem remover aliases |
| ADMIN_HASH | Credencial administrativa própria do QA, no mecanismo existente. Obrigatória além de Access |
| REVIEW_OWNER_SHA256 | Usado somente no modo original com mTLS. Nenhum certificado exigido no QA com Access |
| DB / ASSETS | D1 exclusivo do QA e arquivos locais de dist |

Manter host, emissor, AUD, identidade e credenciais em bindings protegidos do QA, fora do Git e do frontend. O modelo público omite esses valores. Nunca transportar secrets de produção nem adicionar cabeçalhos de identidade em proxies do cliente.

## 2. O que o Worker verifica

O [roteador de Static Assets](https://developers.cloudflare.com/workers/configuration/cloudflare-access/#ctxaccess-limitations) não repassa ctx.access. O [verificador](src/access.ts) lê apenas Cf-Access-Jwt-Assertion e segue a [validação programática de JWT](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/). A origem HTTPS canônica de request.url deve coincidir com o host fixado. Host fornecido pelo cliente, headers de e-mail, cookies Access e ctx.access não concedem permissão. Flag selecionada fora do QA ou qualquer erro resulta em recusa, sem tentar o certificado.

- Máximo de 8.192 caracteres, três segmentos base64url canônicos, sem cabeçalho repetido ou membros JSON duplicados. Somente RS256 por WebCrypto, kid obrigatório e typ JWT se presente. Bloqueia referências de chave fornecidas pelo cliente. Lê as claims somente após verificar a assinatura.
- Busca exclusiva em ACCESS_TEAM_DOMAIN + `/cdn-cgi/access/certs`, sem encaminhar credenciais nem seguir redirect. Timeout de 3 s, até 64 KiB e oito chaves públicas RSA. Mantém um emissor por instância, cache por até 5 min e intervalo de 10 s entre tentativas de atualização. Um kid novo permite atualizar após o intervalo. Pode haver recusa temporária na rotação. Nenhuma chave vencida em caso de indisponibilidade. Não há introspecção de revogação em cada requisição. Revogar na borda também e manter sessões curtas.
- Exige iss exato, aud como lista unitária do QA, type app, exp futuro, sub e email exatos. A política local rejeita listas com vários públicos por ambiguidade. A Cloudflare documenta o e-mail verificado pelo IdP. Recusa email_verified diferente de true se presente, sem exigir esse campo adicional. Valida nbf e iat quando presentes, sem aceitar valor futuro. Recusa token global e common_name de serviço. O JWT é reutilizável durante sua validade dentro do mesmo contexto. Não concede papel, verba nem decisão por si só.
- [Worker](src/worker.ts) aguarda a verificação uma vez antes de servir arquivos, login e API. Arquivos só por GET/HEAD, sem encaminhar cookies ou identidade ao binding. Login requer senha Admin. Os demais dados exigem sessão D1 Admin não vencida. O identificador de sessão incorpora a configuração de identidade na entrada do hash, invalidando a sessão do modo antigo ou de outro app. A sessão continua Secure, HttpOnly e SameSite Strict. POST exige a mesma origem e JSON. Fechar a sessão do painel não encerra a sessão do IdP.
- A autorização calculada no servidor vale para revisão comercial, design, marketing, simulação, indicadores de estado, motor e sincronização Shopify. Dados, resultados, controles e aprovações passam pelo mesmo bloqueio. Webhook recusado neste modo. O Worker rejeita agendamento em QA e ignora o evento scheduled. Pausa, limites, reservas e deduplicação permanecem independentes. A resposta de acesso negado não explica qual valor divergiu. Não ativar captura de cabeçalhos, cookies ou corpos em logs de borda.

## 3. Isolamento, preparação e retorno

1. Revisar o SHA e a autorização de implantação separadamente. Manter o QA em pausa, sem trabalho em andamento, sem credenciais de provedores, sem agenda ou integrações. Registrar em local restrito versão anterior, configuração e possibilidade de recuperação do D1. Conferir na conta os dois IDs efetivos por metadados independentes. O identificador fictício do arquivo raiz não é a referência de produção.
2. Usar somente [wrangler.qa.toml](wrangler.qa.toml) como modelo. O nome é dropai-qa, run_worker_first está ativo, previews estão desativados e [crons é uma lista vazia](https://developers.cloudflare.com/workers/wrangler/configuration/#triggers). Não herda o cron da raiz. A [flag fetch_redirect_error](https://developers.cloudflare.com/workers/configuration/compatibility-flags/) permite redirect error com a data de compatibilidade de julho. Sem ela o Worker local recusava a própria construção da requisição JWKS. A configuração da raiz não foi alterada.
3. Injetar D1_QA_ID e D1_PROD_ID no processo local por canal seguro. Executar na raiz os comandos offline abaixo. O primeiro gera uma cópia privada ignorada pelo Git, com permissões restritas, sem sobrescrever arquivo existente. O segundo confere a igualdade com o modelo e deve ser repetido imediatamente antes de qualquer migração ou publicação futura. O script recusa UUIDs inválidos, nulos, iguais e cópias modificadas. Não verifica a quem os IDs pertencem e não impede alguém de chamar Wrangler diretamente.

```sh
python3 tools/prepare_qa.py
python3 tools/prepare_qa.py --check
```

4. **Somente após aprovação separada.** Validar o nome físico e o ID do D1 já existente, criar backup restrito e testar restauração isolada. Listar migrações aplicadas e revisar as faltantes até 0008. A 05B.2 não cria migração. Interromper diante de divergência de esquema. Usar exclusivamente o arquivo `--config wrangler.qa.private.toml` para o banco QA e o Worker QA em cada operação autorizada. Não usar a configuração raiz, comandos genéricos de deploy/migrate nem provisionamento implícito. Conferir os bindings mantidos, ausência de rotas adicionais, proteção Access e previews desligados antes e depois da mudança. A configuração inicial tem MAX_LEVEL numérico 1 e orçamento zero.
5. **Reversão.** Bloquear o acesso na borda durante a intervenção. Pausar e zerar consumo, registrar reservas e não reenviar chamadas incertas. Repor a versão de QA anteriormente verificada com os bindings próprios, manter Access protegendo a borda e agenda desligada. Uma versão antiga pode exigir mTLS. Se não houver método seguro comprovado, manter o acesso bloqueado. Preservar banco e histórico. Restaurar backup apenas em destino isolado, com conferência e autorização próprias. Sem DROP ou intervenção na produção.

## 4. Aceite real futuro, antes de qualquer provedor

- Sem login na borda, outra identidade, app diferente ou preview, não deve haver painel ou dados. Com titular válido, arquivos e login abrem. Sem senha, com senha inválida, sessão antiga ou após logout, API administrativa deve recusar. Só depois de Access e Admin válidos conferir em Central de agentes → Conectividade a indicação de titular verificado. Verificar também recusa de origem diferente, pausa, agenda desligada e zero chamadas financeiras. Não registrar JWT, claims ou identificação em evidências.
- Parar se o roteador real não repassar a asserção assinada, se o host, as chaves ou o formato de identidade divergirem ou se algum teste negativo conceder acesso. Não contornar com cabeçalhos alternativos. Registrar somente estado, horário e código sanitizado.
- Após essa prova e **outra janela de ativação autorizada**, seguir [a sonda Luna](ACTIVATION.md#três-testes-futuros-separados-somente-com-autorização). Exige credencial restrita nova, escopo, saldo existente verificado e deploy aprovado. O limite externo autorizado de US$ 0,10 em saldo existente não é o teto operacional configurado. Proposta interna de US$ 0,001, uma chamada, reserva conservadora US$ 0,000916, até 128 tokens de saída, sem ferramentas nem busca. MAX_LEVEL numérico 2, controle D1 nível 2, AI_ENABLED, AI_ROTATED e AI_SPEND_CONFIRMED em texto true somente nessa janela. Revisar todos os tetos conforme o guia. Requer revisão própria da configuração, pois o preflight inicial exige nível 1 e consumo zero. Uma reserva de sonda encerra a possibilidade de repetir no mesmo banco. Uma resposta prova apenas essa chamada Luna. Em falha ambígua reconciliar antes de qualquer nova decisão. Manter AI_WEB_ENABLED, AI_ASSISTED_ENABLED, LEGACY_AI_ENABLED, SHOP_READ_ENABLED e CJ_READ_ENABLED desligados e nenhum cron.
- **CJ permanece bloqueada.** O titular deve invalidar a chave exposta e as sessões/tokens derivados pelo procedimento oficial, confirmar a revogação em canal seguro e usar chave nova. A [CJ documenta cache por conta de 24 h](https://developers.cjdropshipping.com/en/api/api2/api/auth.html) tanto para emissão quanto renovação. Reemitir não comprova que o par anterior foi invalidado. Sem prova, parar. Em escopo posterior autorizado, o adaptador precisaria do token de acesso vigente em CJ_ACCESS_TOKEN e de sua expiração real em CJ_TOKEN_EXPIRES_AT. Não colocar a API key nesse binding nem publicar os valores.

## 5. Reprodução local

Node 24 e Python 3.11+. Em checkout limpo sem arquivos privados, configurações reais ou credenciais, executar

```sh
npm ci --no-audit --no-fund
STUDY='' WRANGLER_SEND_METRICS=false npm run check
```

O build gera os arquivos usados pelo ensaio de integração. [Testes de assinatura](test/access.test.ts) usam pares RSA efêmeros, relógio controlado e JWKS sintético, incluindo timeout, rotação, emissor, audiência, duplicação, mTLS revogado e isolamento do D1. [Ensaio HTTP](test/access-http.mjs) compila o Worker, usa roteador de Static Assets do Miniflare, HTML e JS do build e um D1 descartável. Somente o JWKS sintético é atendido. Qualquer outra saída é bloqueada e contada. O laboratório usa MAX_LEVEL numérico 2 para testar o bloqueio com limites zerados. Não comprova habilitação Zero Trust, emissão real, saldo ou funcionamento dos provedores.

## 05B.3 • Recusa do login administrativo

O evento `Acesso / Login / Recusado` é gravado após verificação do Access quando selecionado, origem, JSON, limite de tentativas e validação do campo. Nesse ramo o servidor não encontrou uma credencial que conceda Admin. O evento antigo sozinho não distingue as causas. A pausa das tarefas e o nível 1 não participam da comparação. A ausência de VIEWER_HASH é válida. A rotação de ADMIN_HASH invalida sessões antigas, exigindo uma nova sessão.

**Primeiro, somente metadados.** Conferir o Worker e ambiente de QA, a [versão que serve o tráfego](https://developers.cloudflare.com/workers/versions-and-deployments/) e possíveis divisões de tráfego. Conferir o nome exato ADMIN_HASH e o tipo secret_text nessa versão. Um mesmo código pode ter configurações diferentes. Ao preparar uma atualização, confirmar a [preservação dos secrets da versão correta](https://developers.cloudflare.com/workers/configuration/secrets/). Não assumir herança da raiz ou da produção. Parar se os metadados já explicarem o problema ou se não for possível garantir a preservação.

O [secret_text da API](https://developers.cloudflare.com/api/workers/secrets/methods/update/) é texto acessado diretamente no ambiente. [Secrets Store](https://developers.cloudflare.com/secrets-store/integrations/workers/) tem outro contrato com leitura assíncrona e não é suportado nesse campo. O formulário envia a string, sem pré-hash. O Worker calcula SHA-256 sobre UTF-8 exato, sem trim, alteração de caixa ou normalização Unicode. O binding esperado é o digest em hexadecimal minúsculo com 64 caracteres, sem Base64, aspas ou quebra de linha. Alterações invisíveis antes do cálculo podem produzir outro digest bem formado. Não testar variantes de senha, ler o segredo ou repetir resets.

**Observação temporária opcional.** Somente em uma atualização de QA autorizada à parte, definir a variável não secreta `QA_LOGIN_DIAGNOSTICS_FROM` com o início da janela em ISO 8601 UTC. Planejar a janela para a próxima tentativa normal. Não criar uma tentativa adicional para o diagnóstico. A observação dura 15 minutos desde esse horário e fica desligada por padrão. Funciona exclusivamente após o JWT do titular validado no host de QA e as verificações existentes do POST /api/login. Não adiciona endpoint, tentativa, permissão ou cookie. O limite continua em 12 solicitações por IP por intervalo de 10 minutos. A resposta de recusa continua idêntica. Se o login funcionar, parar.

Na próxima recusa, o operador autorizado do D1 de QA pode ler apenas a categoria do evento correspondente à janela, sem retornar o campo inteiro. Nenhuma consulta remota foi executada na implementação.

```sql
SELECT at, json_extract(result, '$.adminBinding') AS categoria
FROM activity
WHERE actor='Acesso' AND task='Login' AND status='Recusado'
ORDER BY id DESC LIMIT 1;
```

| Categoria | Interpretação e ação |
|---|---|
| binding_ausente | Ausente ou nulo. Conferir destino, versão e herança do binding. |
| formato_invalido | Tipo diferente de string ou texto fora do contrato. Conferir o método de provisionamento sem inspecionar valores. |
| divergente | Formato compatível, mas o digest calculado não corresponde. Conferir versão ativa e processo de geração, inclusive tratamento de espaços e quebras. Não atribuir a falha ao usuário. |
| Nula ou evento anterior à janela | Inconclusivo. Não inferir divergência. |

O campo expira para novas gravações. Remover a variável após a janela. Preservar o histórico. Para reverter o código, retirar o patch sobre #11 mantendo os bindings atuais e a proteção Access, sem reativar versões antigas com credenciais obsoletas. Sem migração. O [teste HTTP](test/login-qa.mjs) usa apenas credenciais efêmeras e D1 local.
