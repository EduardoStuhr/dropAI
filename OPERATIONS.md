# Operação do dropAI

## Decisões

Worker com arquivos estáticos substitui Pages separado. A mesma origem evita CORS, mantém cookies restritos e simplifica roteamento e Cron. Somente o shell de login e os arquivos estáticos estão públicos. Nenhum dado comercial é empacotado. O D1 armazena a pesquisa em blocos na tabela records. A base usa índices de chave e estruturas separadas para sessões, limites, auditoria, revisão, deduplicação e bloqueio de execução. Nenhum SDK externo é necessário no navegador.

## Análises da Fase 03

NEXUS encadeia ATLAS, MERCURY e TITAN antes de consolidar riscos. Falha interrompe o lote e registra o agente. ATLAS compara observações por mercado, usa nichos como referência quando não existe feed. MERCURY soma os critérios já pesquisados e compara ofertas por ID. Não infere vendas. TITAN compara referências e soma custo e frete de saldos externos quando recebidos. O ranking reflete a metodologia de importação, não uma reavaliação autônoma com dados da internet. O financeiro é um simulador, sem conciliação contábil.

FEED_URL, opcional e restrito ao servidor, aponta para um endpoint HTTPS confiável e licenciado, sem redirecionamentos. JSON com até 150 objetos e 65 mil caracteres. Cada linha traz id no formato Pnn, market, date ISO UTC e kind. Para demand inclua volume, sellers, price. Para stock inclua supplier, stock, cost, freight e days. Unidades e moeda precisam ser consistentes por mercado. Não enviar dados pessoais. O histórico de resultados fica na activity. A comparação usa o último feed salvo, sem interpolar períodos ausentes. Feed ausente não aciona pesquisa externa.

## Autonomia

MAX_LEVEL ausente equivale a 1. Nível 1 limita a análise a fontes habilitadas. Nível 2 permite análise com IA sob limites e criação de solicitações de revisão. Nível 3 adiciona aprovação para cada nova tarefa de IA. A leitura da Shopify é exclusivamente manual e começa desabilitada. Aumentar exige mudar o teto no servidor e depois escolher o nível no painel. Não há escrita comercial em nenhum nível. A aprovação altera somente o estado da revisão, sem efeito comercial. O bloqueio manual impede novas etapas, não desfaz uma requisição em voo. O botão de agenda é independente do bloqueio. Para o motor legado há limite de 40 execuções por dia UTC, lease de 180 segundos. A retenção dos logs é manual e a tela lista os últimos 100 eventos.

## Shopify somente leitura

A preparação 005A substitui as instruções anteriores. Consulte [contrato, limites e recuperação](COMMERCIAL.md). A política contempla apenas `read_products`, `read_inventory` e `read_locations`. A ausência do último desativa locais e saldos por local. Não autorize pedidos nem escrita. Nenhuma assinatura de evento deve ser criada nesta fase.

## OpenAI

Configuração e controle em [ENGINE.md](ENGINE.md). O parecer direto da Fase 03 foi descontinuado. O simulador continua aceitando uma hipótese de custo em reais. O histórico antigo fica na tabela activity e não é somado novamente ao novo livro de consumo.

## Segurança e operação

Sessão opaca de oito horas, cookie Secure, HttpOnly, SameSite Strict, sem localStorage. Requisições de mutação validam origem e JSON, exceto webhook autenticado. O perfil de leitura pode consultar e baixar todas as pesquisas. Não o conceda a usuários sem autorização para os relatórios. Login limitado por IP a 12 tentativas em janela de dez minutos. Monitorar abuso distribuído. A auditoria identifica o perfil, não uma pessoa. Para múltiplos operadores, implementar identidade individual com Access e MFA antes de distribuir senhas. Rotacionar ADMIN_HASH e VIEWER_HASH para revogar sessões. Um administrador de D1 pode alterar o histórico. Não é auditoria imutável.

Limites da camada gratuita são compartilhados com outros sistemas da conta. Dimensionar pelo uso real, em especial CPU e tamanho do histórico. Sem upgrade automático neste código. [Workers](https://developers.cloudflare.com/workers/platform/limits/) · [D1](https://developers.cloudflare.com/d1/platform/pricing/).

## Homologação isolada

Execute `npm run check` conforme o README. O teste de integração injeta respostas no Worker de teste e usa somente um D1 local descartável. Não reutilize bancos, credenciais ou arquivos privados. A suíte HTTP testa os dois gatilhos e revoga sessões somente nesse ambiente. A verificação de recuperação lê a origem em modo de leitura e compara 14 tabelas, integridade e chaves estrangeiras após backup e restauração. Uma restauração remota exige outro procedimento e autorização.

Para rotação, no Dev Dashboard da Shopify abra o aplicativo, Settings, Credentials e Rotate. Cadastre o novo valor no Worker autorizado como Secret, valide a transição de tokens e assinaturas e revogue o antigo no painel do aplicativo. Confirme somente tipo e data da rotação. Para OpenAI, revogue chaves divulgadas, revise o uso do projeto e cadastre a substituta diretamente como Secret. O fato de o campo ser protegido não certifica a rotação.

[Credenciais do aplicativo](https://shopify.dev/docs/apps/build/authentication-authorization/client-secrets) · [Paginação](https://shopify.dev/docs/api/usage/pagination-graphql) · [Limites](https://shopify.dev/docs/api/usage/limits) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) · [Segredos do Worker](https://developers.cloudflare.com/workers/configuration/secrets/)

## Revisão comercial 006A

Consulte [validação offline](VALIDATION.md) para a migração 0004, recuperação, atribuição ao titular e análises locais. Nenhum agente toma decisões comerciais.
