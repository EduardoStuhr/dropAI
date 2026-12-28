# 06B e preparação 07B • relatório de entrega

28/12/2026 · Base [PR #20](https://github.com/EduardoStuhr/dropAI/pull/20) em `751c8c7857a7ebc01ef134ffe2b6b22b9faadd8a`. O [primeiro commit](https://github.com/EduardoStuhr/dropAI/commit/087012f254111728b3dbff23da36f6b86107b1dd) contém a [matriz 06B](ELIGIBILITY.md). O segundo acrescenta o estúdio e sua revisão técnica. Código em avaliação. Gasto incremental R$ 0, sem chamada real a provedor, publicação, migração remota ou mudança de permissões.

## Decisão

**Venda e publicação bloqueadas.** O painel pode registrar a decisão humana de que o material foi examinado ou reprovado. Não há evidência suficiente de demanda, margem, CAC ou identidade comercial de um produto. A estrutura visual privada pode ser testada em paralelo. Nada nessa entrega aprova fornecedor, amostra, produto, marca, domínio, conteúdo legal ou investimento.

| Área | Entregue e exercitado localmente | Pendente de evidência |
|---|---|---|
| 06B | 14 critérios por candidato, lacunas, origem, datas, ações versionadas e histórico | Validação de cada fonte e decisão comercial independente |
| Mercado | Declaração separada de observação e projeção. ML e Google Trends bloqueados, contratos documentados | Acesso, limites, custo, autorização e evidência específica de preço e demanda |
| Fornecedor | Vínculos e expiração da cadeia C4 → estoque → estimativa, sem nova chamada | Mesmo item, depósito, amostra, destino, serviço, estoque e custos confirmados |
| Financeiro | Testes independentes de coorte, unidade, período, moeda, contribuição e CAC | Ingestão conciliada não disponível. O painel não aceita lançamentos do cliente para fechar a matriz. |
| Agentes | Dez perfis e DAG preservados, projeções revalidadas, estilo opcional separado da evidência | Sem reteste com IA, BCB, CJ ou Shopify reais |
| 07B | Prévia e estilos versionados, sem fluxo comercial | Identidade e domínio, fotos autorizadas, produto elegível, alegações, políticas, revisão e homologação |

## Usar o estúdio

1. No painel do titular, abrir **Estúdio privado**. O desenho editorial inicial é uma configuração de interface. Sem linha no banco a tela indica que ainda não há versão salva. O nome começa vazio, fica em memória no componente React e é descartado ao sair da página. Não inserir dados pessoais.
2. Comparar Editorial, Modular e Orgânica, trocar as paletas Argila, Floresta e Oceano e experimentar as famílias de sistema serifada, sem serifa e monoespaçada. O sistema visual reaproveita a organização por cor, tipografia e composição do laboratório com CSS isolado e desenhos geométricos SVG locais. Nenhum arquivo de catálogo ou exemplo do laboratório é carregado.
3. Alternar Início, Coleção, Detalhe, Ajuda e Políticas. Testar a largura de celular. As formas são abstratas e os espaços vazios identificam as lacunas. Não existe upload, compra, checkout, exportação ou publicação. A lista de ativos continua pendente.
4. Salvar apenas o estilo. Para retomar, abrir o histórico, selecionar uma versão e salvar uma nova. A seleção do estilo anterior não substitui o consentimento atual. Se desejar retirar o uso conceitual, desmarcar a opção de PIXEL e ORION e salvar. Só o estilo da versão mais recente com opção ativa pode entrar em uma análise Assistida separadamente autorizada. A indicação fica marcada como rascunho, sem fato, preço ou autorização. Não há chamada de IA ao salvar. O nome não é enviado.
5. A leitura interna de elegibilidade só projeta tema, versão e vencimento em caso de vínculo elegível com revisão corrente. O cliente não escolhe nem persiste SKU. Reabrir para observar mudanças feitas em outra aba. Não há vínculo positivo demonstrável com as fontes de hoje. Uma ficha real ou lançamento exigirá trabalho e homologação posteriores.

## Segurança e dados

[Worker](src/worker.ts) → [GET/POST /api/atelier](src/atelier/api.ts) exige QA, Access verificado do titular e Admin. POST requer JSON na origem da aplicação. Campos fechados id, version, direction, palette, face e brief booleano opcional, falso por padrão. Não existe parâmetro de publicação. UUID garante replay idempotente do sucesso. Gravação condicional com versão única, pausa e limite de 12 tentativas/min. A [0013](migrations/0013.sql) acrescenta apenas atelier_drafts. Retorna os dez estilos mais recentes, sem e-mail, nome de marca, token ou histórico legado. O titular pode experimentar opções em pausa, sem gravar nova versão. O GET não efetua leitura de rede. Os endpoints de laboratório continuam fechados.

## Prova reproduzível

Checkout limpo, Node 24 e Python 3. Chromium via Playwright Python instalado localmente. Defina CHROMIUM para o executável local quando necessário. Os testes de interface abrem o build com requisições interceptadas e ambiente descartável, sem login externo. PREVIEW_DIR opcional deve apontar a um diretório privado existente fora do repositório para inspeção local de capturas.

```sh
npm ci --no-audit --no-fund
WRANGLER_SEND_METRICS=false STUDY='' npm run check
python3 test/display.py
python3 test/sources-ui.py
python3 test/agents-ui.py
python3 test/atelier-ui.py
```

- Resultado local acumulado de 172 testes de unidade/contrato e 36 de integração aprovados, 1 SKIP de estudo privado e 0 falhas. Typecheck e build passaram. Avisos de empacotamento sobre a diretiva use client de lucide-react não bloquearam o build.
- [Testes 06B](test/eligibility.test.ts), [07B](test/atelier.test.ts) e [Worker local](test/access-http.mjs) cobrem fontes incompatíveis, expiração, invalidação, adulteração, tentativas de aprovação e publicação, CSRF, falta de identidade, somente leitura, concorrência, pausa, idempotência e cota. Ensaios transacionais 0012 e 0013 com rollback e reaplicação. [Restauração](tools/restore_check.py) de 29 tabelas selecionadas em destino descartável, com registros em ambas as novas tabelas e verificação de integridade. Sem acesso ao D1 remoto.
- Chromium 158 em 390 e 1440 px passou nas quatro suítes. A [nova suíte](test/atelier-ui.py) usa handlers reais com SQLite em memória e interceptação do painel. Exercita matriz vazia, registro, revisão, reprovação, revogação, teclado, 15 combinações de direção e página, persistência, ausência do nome nas requisições e controles desativados. Os testes de navegador rodam fora da CI. A CI pública usa npm run check.
- Conferir o SHA e o resultado da execução no PR. O resultado local não é comprovação de deploy nem substitui aceite do Dot.

## Sequência de QA para o Dot, somente após liberação

1. Preservar a consulta C4 independente do #19 e a implantação separada do #20. Não recuperar VID, repetir chamada ou reservar 30 pontos. O vínculo não é retroativo. Respeitar janela de 15 minutos e dia UTC. Não alterar teto, agenda, chaves, flags de leitura ou escopos.
2. Conferir versão-base #20 com 0011, host, Access, D1 QA distinto, pausa, cron vazio, gates externos fechados e backup restrito com restauração isolada. Conferir ledger, execuções, cofre e ponteiros de snapshots por contagem e integridade, sem exibir conteúdo.
3. Aplicar somente 0012 e 0013 na ordem se ainda ausentes, sem seed. Conferir novas tabelas vazias e totais anteriores. Uma liberação intermediária só do primeiro commit exige apenas 0012. O segundo depende de ambas.
4. Usar Worker e dist do mesmo commit. No multipart Cloudflare definir Content-Type por arquivo, HTML text/html, JS application/javascript, CSS text/css. Não enviar o índice como application/octet-stream. Confirmar MIME e navegação protegida. Verificar negações anônimas e de papéis, estados vazios e bloqueios sem inserir candidatos fictícios ou acionar provedores. Em pausa não salvar. Conferir que ledger, agenda, Shopify e pontos CJ não mudaram.
5. Para reverter manter pausa e gates fechados, restaurar bundle e assets do #20 conferido. Não apagar tabelas ou sobrescrever o banco. Preservar decisões, versões, auditoria, ledger e ponteiros. O #20 não interpreta reprovações de 06B. Não retomar assistidas de candidatos bloqueados antes de reconciliar os pareceres. Produção fica fora deste procedimento.
