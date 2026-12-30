# 11.6 · Gubo — integração de treinamento em sandbox, NO-GO

> Este documento descreve somente o leitor restrito original. Para o fluxo isolado de outra chave TEST, ver [Ensaio Gubo no QA](GUBO-ENSAIO.md).

Base PR29 dbaabf02a3a0b5384ea8bc90e0050e2da2081e97. Não há credencial no repo, chamada real, contratação, dado fiscal ou de cliente, pedido, pagamento, carteira, vínculo, envio ou produção. Nenhum deploy/merge.

## Contrato verificado nas páginas oficiais

- [Visão geral](https://gubo.com.br/docs-api) e [Início rápido](https://gubo.com.br/docs-api/inicio-rapido): endereço canônico api.gubo.com.br/v1, mesmo host para ambos os modos. [Autenticação](https://gubo.com.br/docs-api/autenticacao): chave de servidor com prefixo gubo_test_; resposta exige Gubo-Modo: teste. [Conexão](https://gubo.com.br/docs-api/conexao) permite validar o modo, situação e escopos.
- [Catálogo](https://gubo.com.br/docs-api/catalogo): dados da própria marca, não catálogo geral de fornecedores. Disponibilidade por variante é booleano, não quantidade; preço de referência não é preço de pedido. Vínculos em modo teste não são vínculos produtivos.
- [Fretes](https://gubo.com.br/docs-api/fretes) e [modo teste](https://gubo.com.br/docs-api/modo-teste): CEP comum pode consultar transportadoras reais mesmo no sandbox. Apenas cenário oficial 00000-100 (resultado sem opções, frete indisponível) é permitido neste recorte. Não enviar CEP de cliente ou real. Uma cotação de cenário não é orçamento comercial. A produção e entrega de teste seriam simuladas e a carteira fictícia, mas nenhuma rota de pedido/carteira é implementada aqui.

## Configuração e limites

- App QA e titular autenticado por Access, sessão Admin e POST mesma origem/CSRF do checklist existente. **GUBO_SANDBOX_ENABLED=false, GUBO_SCOPE_CONFIRMED=false** por padrão; preflight valida ambos OFF. Segredo futuro exclusivamente GUBO_TEST_API_KEY no Worker QA, não no navegador ou prompt. Sem prefixo gubo_test_, rejeitar antes da rede. Não criar/rotacionar chave ou ativar gates neste PR. Criar futuramente chave personalizada restrita a catalogo:ler + fretes:cotar (catalogo:ler isolado serve apenas para catálogo); chave com demais escopos falha fechado após GET /conexao. Não aceitar credencial live ou modificar permissões existentes.
- Somente durante uma leitura manual autorizada, a fila precisa estar retomada e a agenda desligada em todas as verificações, inclusive após a última resposta e antes de devolver o resultado. Fora da janela, manter o QA pausado e a agenda desligada. Uma intenção UUID, três tentativas/dia UTC, lease de um minuto, sem retry/polling. Cada tentativa: GET /conexao, GET /catalogo/variantes?limite=10; opcional POST /fretes/cotacoes para uma unidade da primeira variante disponível validada, somente CEP de cenário fixo. Sem SKU, CEP, URL, quantidade, cursor ou destinatário enviados pelo usuário. Sem seguir redirect, Location ou página adicional. Não chamar qualquer outro endpoint.
- Respostas exigem cabeçalho de modo teste, conexão ativa e escopo mínimo exato no corpo. Payload limitado e validado, sem parcial, sem erro de fornecedor exibido. Preço em centavos; não exibir SKU vinculado, nome de loja, nome de chave, prefixo ou ID de cotação. Resultado temporário privado; apenas códigos padrão da variante sanitizados, disponibilidade anunciada e preço de referência. Ausência de catálogo/variante é dado ausente, não inventar; cotação pendente não é repetida e opção inesperada ou não simulada falha fechada. Nenhum payload persistido, apenas contadores técnicos existentes.

**Pedidos → Gubo · Sandbox** mostra desligado até configuração; após autorização separada, clique em consultar catálogo ou testar indisponibilidade, resultado efêmero. Não há prova de estoque, reserva, custo entregue, contrato, emissão fiscal ou operação comercial. NEXUS/TITAN/APOLLO/SENTINEL recebem apenas instrução fixa sobre limites do cenário, não dados da marca ou API. Nenhum agente é autorizado a chamar Gubo. Testes usam fixtures locais e navegador interceptado, não comprovam credencial/alcance real nem cadastro de produtos. Não realizar checkout, ordem de produção, pagamento, vínculo ou chamada fiscal real. Verificar operador, custos, fiscal e escopo separadamente antes de qualquer produção.

Para reversão da correção 11.8, seguir a seção de controle abaixo.

## Correção de compatibilidade 11.7 (sandbox, tamanho único)
A leitura autenticada de teste fornecida pelo titular confirmou um SKU padrão com o tamanho literal `ÚNICO`. O [contrato de catálogo](https://gubo.com.br/docs-api/catalogo) define o SKU padrão como a composição produto-cor-tamanho, e a resposta traz o vinculado (se houver) ou padrão. O leitor mantém ASCII para produto/cor/vínculo separado, aceita somente o tamanho NFC literal `ÚNICO` além dos tamanhos ASCII, exige a composição exatamente igual, e valida limites e padrões sensíveis sem normalizar a identidade enviada. Não aceita Unicode genérico, decomposição, caracteres de controle, homoglifos, URL, espaços ou alias livre com acentos. A fixture local do código observado é sanitizada, sem IDs de conta/chave/PII; a cotação no teste é mock, não frete real. A resposta mantém todos os bloqueios originais. A chave e a conexão reais, os demais campos obrigatórios (escopo/prefixo/expiração, cor estruturada, motivo da disponibilidade, cursor) e o comportamento de cotação não foram revalidados por este patch. O contrato continua fechando falhas sem resultado parcial.

## 11.8 · Pausa e agenda

Base [PR #32](https://github.com/EduardoStuhr/dropAI/pull/32) em `9814607d6225b7e3ebe61507c74ac3f24c4207a2`. O relato de Dot (nenhuma requisição Gubo, nenhuma reserva correspondente) é compatível com o bloqueio reproduzido antes da rede. A tentativa real não tinha diagnóstico por etapa. A correção local não confirma acesso ao fornecedor.

Em SQLite e D1 local, `json_set('{}','$.paused',json_extract('false','$'))` produz o inteiro 0. O teste estrito de leitura manual rejeitava esse valor. A [rota](src/worker.ts) agora mantém o tipo com `json(?)` aplicado ao valor serializado. O [controle comum](src/control.ts) confere os tipos armazenados antes da extração. As proteções SQL de fila, reserva e gravação usam a mesma validação.

- Aceitam-se apenas booleanos JSON e, no armazenamento legado, inteiros 0 e 1. Ler não altera o banco. A próxima escrita válida normaliza ambas as flags na própria linha, sem substituir os outros campos com uma leitura antiga. A API continua exigindo booleanos para essas duas chaves.
- Campo ausente, repetido, nulo, string, decimal ou outro valor inválido mantém a execução bloqueada. Não presumir agenda confirmada. A rota recusa a escrita ordinária com 409. Não corrigir manualmente por tentativa. Revisar com o responsável antes de recuperar o registro.
- Em repouso, `paused=true` e `scheduled=false`. Durante a janela autorizada de consulta manual, `paused=false` e `scheduled=false`. A pausa sempre interrompe o fluxo e invalida o resultado parcial. Retomar a fila não dispara consulta. Não habilitar agenda em QA.
- Diagnóstico fechado após autenticação. `REQUEST`, `CONFIG`, `CONTROL`, `PAUSED` e `SCHEDULED` identificam formato, configuração ou controle. O controle é reavaliado também durante a operação. `QUOTA` e `INTENT` indicam reserva ou repetição. `CONNECTION`, `SCOPES`, `CATALOG`, `FREIGHT`, `GRANT` e `ORDERS` indicam a etapa da leitura. Uma etapa não prova que o provedor recebeu a requisição. Sem mensagem externa, corpo, cabeçalhos, identificadores ou credenciais no diagnóstico. Uma falha anterior à reserva não consome tentativa. Não repetir automaticamente nem limpar contadores.

### Verificação e reversão

Rodar localmente com Node 24 após instalar o lockfile. O [teste HTTP](test/access-http.mjs) usa Worker e D1 descartáveis, Access sintético, sessão Admin e transportes interceptados. Exercita pausa, bloqueio antes da reserva, retomada, metadados de pedidos e Gubo com variante de tamanho único, limite e nova pausa. Confere `json_type` no banco e o estado pela API. O teste antigo regravava os campos antes da consulta e escondia o defeito. A fixture de corrida usa booleanos JSON explícitos, pois números vinculados diretamente pelo D1 local viram 0.0 e 1.0, inválidos para o controle.

```sh
node --experimental-strip-types --test test/control-flags.test.ts test/engine.test.ts test/gubo.test.ts test/order-read.test.ts
WRANGLER_SEND_METRICS=false STUDY='' npm run check
CHROMIUM=/caminho/para/chromium python3 test/atelier-ui.py
```

Para a conferência separada de Dot, manter integrações desligadas, cron inativo e ausência de tarefas em execução. Conferir primeiro os tipos e a pausa com o titular, sem consultar provedores. Um teste de fornecedor requer janela própria e confirmação independente. Ao encerrar, conferir pausa ativa e agenda e gates desligados. Não alterar segredos, escopos ou cotas. Nenhuma migração ou exportação de D1 nesta entrega.

Em caso de reversão autorizada, manter o QA pausado, agenda e gates desligados. Restaurar o conjunto anterior de Worker e assets do mesmo SHA, com MIME por arquivo. Preservar banco e histórico. O código anterior pode voltar a escrever inteiros ao mudar o controle, portanto manter leituras suspensas após reversão.
