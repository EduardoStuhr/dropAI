# Operação do dropAI

## Decisões

Worker com arquivos estáticos substitui Pages separado. A mesma origem evita CORS, mantém cookies restritos e simplifica roteamento e Cron. Somente o shell de login e os arquivos estáticos estão públicos. Nenhum dado comercial é empacotado. O D1 armazena a pesquisa em blocos na tabela records. A base usa índices de chave e estruturas separadas para sessões, limites, auditoria, revisão, deduplicação e bloqueio de execução. Nenhum SDK externo é necessário no navegador.

## Execução

NEXUS encadeia ATLAS, MERCURY e TITAN antes de consolidar riscos. Falha interrompe o lote e registra o agente. ATLAS compara observações por mercado, usa nichos como referência quando não existe feed. MERCURY soma os critérios já pesquisados e compara ofertas por ID. Não infere vendas. TITAN compara referências e soma custo e frete de saldos externos quando recebidos. O ranking reflete a metodologia de importação, não uma reavaliação autônoma com dados da internet. O financeiro é um simulador, sem conciliação contábil.

FEED_URL, opcional e restrito ao servidor, aponta para um endpoint HTTPS confiável e licenciado, sem redirecionamentos. JSON com até 150 objetos e 65 mil caracteres. Cada linha traz id no formato Pnn, market, date ISO UTC e kind. Para demand inclua volume, sellers, price. Para stock inclua supplier, stock, cost, freight e days. Unidades e moeda precisam ser consistentes por mercado. Não enviar dados pessoais. O histórico de resultados fica na activity. A comparação usa o último feed salvo, sem interpolar períodos ausentes. Feed ausente não aciona pesquisa externa.

## Autonomia

MAX_LEVEL ausente equivale a 1. Nível 1 limita a análise a fontes habilitadas. Nível 2 permite criar solicitações de revisão de risco. Nível 3 permite acrescentar sincronização de leitura no Cron. Aumentar exige mudar o teto no servidor e depois escolher o nível no painel. Não há escrita comercial em nenhum nível. A aprovação altera somente o estado da revisão, sem efeito comercial. O bloqueio manual impede novas etapas, não desfaz uma requisição em voo. O botão de agenda é independente do bloqueio. Limite de 40 execuções por dia UTC, lease de 180 segundos. A retenção dos logs é manual e a tela lista os últimos 100 eventos.

## Shopify somente leitura

1. No Dev Dashboard da organização proprietária crie um app e uma versão. Em Access configure apenas read_products, read_inventory e read_orders. Solicite somente as permissões de dados de pedidos exigidas para a organização. Não pedir read_all_orders. Publique a versão e instale o app apenas na loja autorizada após aprovação.
2. Se o app e a loja pertencem à mesma organização elegível, use Settings do app para obter Client ID e Client secret. Configure SHOP_DOMAIN (domínio myshopify.com sem protocolo), SHOP_CLIENT_ID e SHOP_SECRET no Worker. O Worker pede um token temporário pelo grant client_credentials durante a sincronização. Alternativa para outro fluxo autorizado: SHOP_TOKEN offline emitido por instalação OAuth externa. Este projeto não implementa a tela de consentimento OAuth de terceiros.
3. Execute Sincronizar em Configurações. A versão é 2026-07. A consulta valida a lista de escopos, lê no máximo cinco páginas de 50 por coleção e só substitui o retrato quando todas as páginas terminam. Pedidos limitados à janela permitida pela Shopify. Estoque agregado por variante, sem separação por depósito. Erro HTTP, GraphQL ou excesso de páginas exige nova execução. Toda sincronização preserva o retrato anterior em caso de falha de leitura.
4. Para receber eventos, cadastre a URL HTTPS do ambiente com /api/webhook e os tópicos products/create, products/update, products/delete, orders/create, orders/updated e inventory_levels/update. Use SHOP_SECRET para HMAC do corpo bruto. O recebimento só grava identificador e tópico. A próxima sincronização completa atualiza os dados e marca eventos. Sem subscription automática. Antes de produção, revisar requisitos de privacidade, exclusão e desinstalação aplicáveis à distribuição do app.

[Grant](https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant) · [escopos](https://shopify.dev/docs/api/usage/access-scopes) · [webhooks](https://shopify.dev/docs/apps/build/webhooks/verify-deliveries)

## OpenAI

Requer aprovação separada de gasto. Configurar OPENAI_API_KEY como secret, AI_MODEL com identificador permitido e AI_DAILY_CALLS com teto inteiro de 1 a 20. Padrão zero. Botão manual disponível após execução do agente. A chamada usa Responses com store desligado, entrada truncada a 2.200 caracteres de resultados e saída limitada a 350 tokens. Sem ferramentas do modelo ou autorização de escrita. A contagem diária é reservada antes da requisição. Falhas sem usage não são prova de custo zero. Custo monetário depende da tarifa do modelo e do uso real. O campo IA no simulador é uma hipótese mensal em reais. Não envie dados de terceiros sem permissão.

## Segurança e operação

Sessão opaca de oito horas, cookie Secure, HttpOnly, SameSite Strict, sem localStorage. Requisições de mutação validam origem e JSON, exceto webhook autenticado. O perfil de leitura pode consultar e baixar todas as pesquisas. Não o conceda a usuários sem autorização para os relatórios. Login limitado por IP a 12 tentativas em janela de dez minutos. Monitorar abuso distribuído. A auditoria identifica o perfil, não uma pessoa. Para múltiplos operadores, implementar identidade individual com Access e MFA antes de distribuir senhas. Rotacionar ADMIN_HASH e VIEWER_HASH para revogar sessões. Um administrador de D1 pode alterar o histórico. Não é auditoria imutável.

Limites da camada gratuita são compartilhados com outros sistemas da conta. Dimensionar pelo uso real, em especial CPU e tamanho do histórico. Sem upgrade automático neste código. [Workers](https://developers.cloudflare.com/workers/platform/limits/) · [D1](https://developers.cloudflare.com/d1/platform/pricing/).
