# Fase 1 · Verificação manual de uma fonte do ATLAS

Base `07b8b6bbedf001e1c10e85f4db8b4d759f8136f6`. Acesso privado. **NO-GO para seleção, amostra e comércio.**

## O que o operador pode comprovar

Segundo o registro comunicado pelo Dot, a consulta de 30/12/2026 às 14h58 BRT produziu quatro entradas de índice. Só a raiz de DropDrop pode passar pela verificação desta versão. As três referências editoriais continuam no histórico do ATLAS. Uma posição no índice, uma menção e uma declaração do próprio site são graus diferentes de informação. Nenhum desses sinais comprova o fornecedor. A equipe não visitou sites comerciais nesta revisão.

1. Auditar a versão e a permissão de leitura automatizada gratuita do domínio. Dar preferência a uma API oficial ou catálogo autorizado. Termos insuficientes, custo incerto ou permissão ausente bloqueiam a execução. Robots é um veto adicional. A confirmação registra a declaração do operador, não uma análise jurídica dos termos.
2. Após autorização operacional separada, manter os dois gates Tavily e `PROD_GUBO_CATALOG_ENABLED` explicitamente em `false`. A versão segura exige `PROD_PRIMARY_READ_ENABLED="false"`. Só uma janela manual de leitura pode usar `"true"`. Não há segredo novo, agendamento, orçamento de modelo ou nova busca. Conferir cotas gratuitas de Worker/D1 antes de qualquer janela.
3. No painel oficial, com Access do titular e sessão Admin, selecionar nível 2 e retomar com agenda desligada. Em **Pesquisa oficial → Verificação de fonte primária**, conferir domínio, posição, recibo, horário e validade. O limite é o menor entre 24 horas desde o lote e o encerramento de seu mês UTC pela projeção v2. Para o horário informado a janela termina aproximadamente às 14h58 BRT de 31/12. O valor efetivo é calculado em D1 a partir do instante do lote. Expirou ou sumiu o vínculo? Parar. Não regravar datas nem reabrir o lote.
4. **Verificar página uma vez** confirma uma tentativa para aquela origem. POST de mesma origem em `/api/engine`, operação `primaryRead`, UUID local, recibo, posição e `ONE_PUBLIC_PRIMARY_PERMITTED_ZERO_COST`. URL, texto ou parâmetros livres são recusados. O servidor exige os sete perfis ativos, D1 oficial fixado e sem registros QA, lote ATLAS concluído, crédito unitário e recibo íntegro. Uma leitura de estado nunca dispara uma visita.
5. Pausar, voltar ao nível 1 e desligar o gate. Conferir a fase, o instante, as declarações e as lacunas. Comparar os recibos e os totais anteriores de Tavily, ledger, tarefas e supplier_reads. Nenhum deles deve mudar pelo verificador. Não repetir em caso de falha.

## Contrato e recuperação

- Um INSERT condicional em `records`, chave `production/research/primary/v1/<recibo>`, reserva antes da rede. A unicidade vale mesmo com outro UUID ou dispositivo. O fluxo confere controles e valor original do lote antes de cada GET e na gravação condicional. A projeção revalida o hash SHA-256 do registro de origem, validade, autorização dos operadores e campos fechados. A expiração oculta a análise e mantém a trilha. Os registros Tavily v1 e v2 permanecem intactos.
- No máximo dois GETs HTTPS literais em dez segundos no mesmo host. Primeiro `/robots.txt` em texto de até 512 KiB. Somente depois a raiz em HTML de até 1 MiB. Sem repasse de cabeçalhos do titular, credenciais, cookies, destino vindo do cliente, redirecionamento, paginação ou navegação. HTTP 200 e UTF-8 obrigatórios. A implementação conservadora bloqueia ausência ou erro do robots, regra de raiz proibitiva de qualquer grupo, extensões desconhecidas, cabeçalhos restritivos e diretivas meta restritivas reconhecidas. Não tenta resolver desafios ou consentimento de login.
- O diagnóstico guarda a etapa, sem mensagens do servidor remoto. ROBOTS, PAGINA, CONTEUDO e INTERROMPIDO não liberam nova tentativa. RESERVADO ainda pendente após dez segundos aparece como INCERTO. LIDO comprova somente a leitura do documento permitido. Um documento sem marcação útil pode retornar todos os fatos N/D. Nunca há repetição, busca substituta ou desbloqueio por cron.
- A triagem é determinística. O parser processa bytes transitórios do documento público sem executar scripts, carregar links, resolver contexto remoto ou enviar texto a modelos. Não extrai nome de pessoa, contatos, endereço, cookies ou texto livre. Menções são apenas chaves de vocabulário fechado, inclusive quando há negação ou ambiguidade. Podem faltar em HTML dinâmico ou texto fragmentado.
- Mudança de release sem migração. Manter o procedimento de backup e restauração privada do D1 antes da promoção. O laboratório verifica 37 tabelas de aplicação, retenção de registros e compatibilidade com 0001–0016. Não reaplicar a migração inicial. No rollback, pausar e desligar o gate antes de retornar ao bundle 49 e seu manifesto. Não excluir nem restaurar sobre reservas e recibos. Preservar Access, bindings e MIME de assets por arquivo (text/html, text/css e application/javascript).

## Da página ao dossiê

| Responsável | Saída nesta versão | Evidência ainda exigida |
|---|---|---|
| ATLAS | Índice com posição, URL exata e recibo | Novo lote autorizado em caso de expiração |
| MERCURY | No máximo um Product e uma Offer em JSON-LD com vendedor declarado DropDrop, URL exata, SKU restrito, BRL com dois decimais e disponibilidade categórica opcional | Identidade da variante no catálogo oficial e proposta de aquisição |
| TITAN | Menções de despacho, estoque, frete e prazo | Origem nacional por variante, quantidade, cotação por CEP sem dado de cliente, serviço, validade e SLA |
| IRIS | Menção a troca ou devolução | Política aplicável, responsável, prazo e custo da reversa |
| SENTINEL | Organização autodeclarada, CNPJ textual de taxID com DV válido quando presente, conflitos e veredito sem_prova | Situação cadastral, correspondência da entidade e verificação independente |
| APOLLO | Preço anunciado separado de aquisição. Custo entregue, comparação e margem N/D | Mesma variante, janela, unidades e moeda, custo contratado, logística, tributos, taxas, devoluções e preço de venda |
| NEXUS | Próxima lacuna, sem seleção automática | Todas as provas anteriores antes de shortlist ou finalista. Amostras dependem de Eduardo em 1.11 |

### Gubo e Shopify

Fluxo independente. A rota existente exige confirmação manual, autorização de custo zero, chave de produção com apenas `catalogo:ler` e conexão em modo produção. Nenhuma leitura de carteira, pedido, pagamento ou cotação. Uma página pode ser parcial. O sandbox nunca supre evidência oficial.

A nova comparação lê exclusivamente o último retrato completo e vigente do D1 para o domínio do binding SHOP_DOMAIN. Só considera página completa, SKUs padrão e vinculados idênticos, variante única em DRAFT, item rastreado e política DENY. O limite de frescor é de cinco minutos para Gubo e quinze para Shopify, aplicado o mais curto. Se faltar domínio, versão compatível, escopo, vínculo unívoco ou retrato recente, o resultado é N/D. Um zero da Shopify não representa a quantidade do fornecedor. Não há consulta nova de Shopify, ativação de sincronização em produção, acesso a clientes ou escrita de catálogo.

## Reprodução offline

Node 24, dependências pelo lockfile, Python 3.11+ e Chromium no CI público. Usar cópia limpa sem segredos ou estudo privado.

```sh
npm ci --no-audit --no-fund
WRANGLER_SEND_METRICS=false STUDY='' npm run check
python3 -B test/official-release.py
node --experimental-strip-types --test test/primary.test.ts test/official-http.mjs
```

Os testes usam transporte interceptado e documentos sintéticos. A origem literal nas fixtures exercita a lista de permissão. Os exemplos não descrevem a página real. O teste HTTP usa o Worker de release com autenticação e D1 descartável. O CI executa a interface com conexão bloqueada em 390 e 1440 px.

Referências técnicas consultadas em 30/12/2026 · [Receita Federal, cálculo dos dígitos](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj/) · [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html) · [Cloudflare HTMLRewriter](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/).
