# Operação do dropAI

## Decisões

Worker com arquivos estáticos substitui Pages separado. A mesma origem evita CORS, mantém cookies restritos e simplifica roteamento e Cron. Somente o shell de login e os arquivos estáticos estão públicos. Nenhum dado comercial é empacotado. O D1 armazena a pesquisa em blocos na tabela records. A base usa índices de chave e estruturas separadas para sessões, limites, auditoria, revisão, deduplicação e bloqueio de execução. Nenhum SDK externo é necessário no navegador.

## Análises da Fase 03

NEXUS encadeia ATLAS, MERCURY e TITAN antes de consolidar riscos. Falha interrompe o lote e registra o agente. ATLAS compara observações por mercado, usa nichos como referência quando não existe feed. MERCURY soma os critérios já pesquisados e compara ofertas por ID. Não infere vendas. TITAN compara referências e soma custo e frete de saldos externos quando recebidos. O ranking reflete a metodologia de importação, não uma reavaliação autônoma com dados da internet. O financeiro é um simulador, sem conciliação contábil.

FEED_URL, opcional e restrito ao servidor, aponta para um endpoint HTTPS confiável e licenciado, sem redirecionamentos. JSON com até 150 objetos e 65 mil caracteres. Cada linha traz id no formato Pnn, market, date ISO UTC e kind. Para demand inclua volume, sellers, price. Para stock inclua supplier, stock, cost, freight e days. Unidades e moeda precisam ser consistentes por mercado. Não enviar dados pessoais. O histórico de resultados fica na activity. A comparação usa o último feed salvo, sem interpolar períodos ausentes. Feed ausente não aciona pesquisa externa.

## Autonomia

MAX_LEVEL ausente equivale a 1. Nível 1 limita a análise a fontes habilitadas. Nível 2 permite análise com IA sob limites e criação de solicitações de revisão. Nível 3 adiciona aprovação para cada nova tarefa de IA. O agendamento antigo de sincronização de leitura pertence somente ao gatilho legado. Aumentar exige mudar o teto no servidor e depois escolher o nível no painel. Não há escrita comercial em nenhum nível. A aprovação altera somente o estado da revisão, sem efeito comercial. O bloqueio manual impede novas etapas, não desfaz uma requisição em voo. O botão de agenda é independente do bloqueio. Para o motor legado há limite de 40 execuções por dia UTC, lease de 180 segundos. A retenção dos logs é manual e a tela lista os últimos 100 eventos.

## Shopify somente leitura

1. No Dev Dashboard da organização proprietária crie um app e uma versão. Em Access configure apenas read_products, read_inventory e read_orders. Solicite somente as permissões de dados de pedidos exigidas para a organização. Não pedir read_all_orders. Publique a versão e instale o app apenas na loja autorizada após aprovação.
2. Se o app e a loja pertencem à mesma organização elegível, use Settings do app para obter Client ID e Client secret. Configure SHOP_DOMAIN (domínio myshopify.com sem protocolo), SHOP_CLIENT_ID e SHOP_SECRET no Worker. O Worker pede um token temporário pelo grant client_credentials durante a sincronização. Alternativa para outro fluxo autorizado: SHOP_TOKEN offline emitido por instalação OAuth externa. Este projeto não implementa a tela de consentimento OAuth de terceiros.
3. Execute Sincronizar em Configurações. A versão é 2026-07. A consulta valida a lista de escopos, lê no máximo cinco páginas de 50 por coleção e só substitui o retrato quando todas as páginas terminam. Pedidos limitados à janela permitida pela Shopify. Estoque agregado por variante, sem separação por depósito. Erro HTTP, GraphQL ou excesso de páginas exige nova execução. Toda sincronização preserva o retrato anterior em caso de falha de leitura.
4. Para receber eventos, cadastre a URL HTTPS do ambiente com /api/webhook e os tópicos products/create, products/update, products/delete, orders/create, orders/updated e inventory_levels/update. Use SHOP_SECRET para HMAC do corpo bruto. O recebimento só grava identificador e tópico. A próxima sincronização completa atualiza os dados e marca eventos. Sem subscription automática. Antes de produção, revisar requisitos de privacidade, exclusão e desinstalação aplicáveis à distribuição do app.

[Grant](https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant) · [escopos](https://shopify.dev/docs/api/usage/access-scopes) · [webhooks](https://shopify.dev/docs/apps/build/webhooks/verify-deliveries)

## OpenAI

Configuração e controle em [ENGINE.md](ENGINE.md). O parecer direto da Fase 03 foi descontinuado. O simulador continua aceitando uma hipótese de custo em reais. O histórico antigo fica na tabela activity e não é somado novamente ao novo livro de consumo.

## Segurança e operação

Sessão opaca de oito horas, cookie Secure, HttpOnly, SameSite Strict, sem localStorage. Requisições de mutação validam origem e JSON, exceto webhook autenticado. O perfil de leitura pode consultar e baixar todas as pesquisas. Não o conceda a usuários sem autorização para os relatórios. Login limitado por IP a 12 tentativas em janela de dez minutos. Monitorar abuso distribuído. A auditoria identifica o perfil, não uma pessoa. Para múltiplos operadores, implementar identidade individual com Access e MFA antes de distribuir senhas. Rotacionar ADMIN_HASH e VIEWER_HASH para revogar sessões. Um administrador de D1 pode alterar o histórico. Não é auditoria imutável.

Limites da camada gratuita são compartilhados com outros sistemas da conta. Dimensionar pelo uso real, em especial CPU e tamanho do histórico. Sem upgrade automático neste código. [Workers](https://developers.cloudflare.com/workers/platform/limits/) · [D1](https://developers.cloudflare.com/d1/platform/pricing/).

## Homologação 004.1

Use uma cópia de trabalho isolada, senha local aleatória e uma instância Wrangler descartável. Não reutilize credenciais dos ambientes publicados. A suíte HTTP só usa localhost e revoga as sessões desse banco ao terminar. Não configure o domínio de uma loja real, o feed externo ou credenciais do provedor. Não publique esse ambiente de teste.

1. Siga o README, usando os dados privados autorizados apenas localmente. Execute `npx tsc --noEmit`, `npm run build` e `npm test`. Para a reconciliação adicional, indique o JSON local em STUDY. As fixtures HTTP do provedor de IA e Shopify interceptam chamadas antes da rede. Os valores usados para simular limites ficam em memória.
2. Em uma instância local com `--test-scheduled`, rode `node test/http.mjs` com as opções de leitura e assinatura do README. A rota local de testes dispara os dois handlers sem criar agendas na nuvem. Verifique duplicação, conflito de IDs, dependências e o bloqueio do Cron enquanto a pausa está ativa.
3. Encerre o processo local. Rode `python tools/restore_check.py` no diretório do projeto, com um único D1 local. A origem é aberta em modo de leitura. O ensaio usa duas cópias temporárias privadas, confere integridade, referências e igualdade das linhas em nove tabelas e remove as cópias temporárias. Isso não verifica a restauração do banco remoto. Antes de uma intervenção real, confirme o ponto de recuperação e a janela do D1 Time Travel em cada ambiente e valide uma cópia separada sem expor o banco.
4. Com a agenda desligada, confira as duas larguras de tela do roteiro em ENGINE.md. O botão Interromper deve bloquear o próximo trabalho. A proteção também é consultada antes de cada solicitação Shopify. Requisições já transmitidas podem terminar.

O cliente Shopify usa autenticação efêmera por formulário e consultas GraphQL de leitura. Recusa permissões ausentes ou excedentes, falhas parciais, cursores ausentes ou repetidos e IDs duplicados. HTTP 429 e THROTTLED interrompem a sincronização sem novas tentativas. Preserve o retrato anterior e, após o intervalo indicado pelo provedor, inicie uma sincronização inteira. Não descarte eventos pendentes na falha.

Para rotação, no Dev Dashboard da Shopify abra o aplicativo, Settings, Credentials e Rotate. Cadastre o novo valor no Worker autorizado como Secret, valide a transição de tokens e assinaturas e revogue o antigo no painel do aplicativo. Confirme somente tipo e data da rotação. Para OpenAI, revogue chaves divulgadas, revise o uso do projeto e cadastre a substituta diretamente como Secret. O fato de o campo ser protegido não certifica a rotação.

[Credenciais do aplicativo](https://shopify.dev/docs/apps/build/authentication-authorization/client-secrets) · [Paginação](https://shopify.dev/docs/api/usage/pagination-graphql) · [Limites](https://shopify.dev/docs/api/usage/limits) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) · [Segredos do Worker](https://developers.cloudflare.com/workers/configuration/secrets/)
