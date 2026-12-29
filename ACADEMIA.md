# 11.7 · Academia de agentes

Base fixa [PR #30](https://github.com/EduardoStuhr/dropAI/pull/30) em `aa8cd295c2e2c315ddd1c6cbb43fedfc96da8786`. Versão das fichas e da rubrica **11.7.1**. A decisão comercial permanece **NO-GO**.

## Prática no painel privado

1. Abra **Central de agentes → Academia** com a sessão existente. A fila pode permanecer pausada.
2. Selecione o perfil e leia procedimento, conduta esperada e exemplo a recusar. Use **Praticar com** para avaliar o perfil ou **Avaliar os dez perfis** para os 49 casos.
3. Expanda um caso para conferir conduta, motivo, responsável e ausência de ação adicional. Qualquer divergência reprova o caso e mostra a referência esperada. Confira em separado o registro do motor.
4. **Limpar resultados locais** ou sair da aba descarta a prática. Repetir o exercício com a mesma versão usa as mesmas entradas. Os casos não criam tarefas, memória, provas comerciais, aprovações ou lançamentos no ledger. Não é necessário ativar integrações, retomar a fila ou inserir dados.

A academia é um módulo carregado sob demanda. Seus exercícios são locais no navegador. O painel autenticado mantém a leitura periódica já existente do motor. Não há API de treinamento, entrada livre, link externo de coleta ou envio de cenários ao modelo.

## Fichas executáveis

Os [perfis](src/team.ts), as [ferramentas](src/agents/tools.ts) e o [motor](src/engine.ts) continuam sendo as fontes de papéis, permissões e execução. As fichas combinam [instrução versionada](src/agents/skills.ts), [procedimentos, exemplos e casos](src/academy/practice.ts) e [regras de decisão](src/academy/rules.ts). Alterar instrução, procedimento, caso ou rubrica exige atualizar a edição e rever o gabarito. Não há ajuste de pesos ou aprendizado automático entre execuções.

| Perfil | Casos | Distinção que a ficha exige |
|---|---:|---|
| NEXUS | 4 | Pausa, teto, dependências e aprovações separadas de gasto e despacho |
| ATLAS | 4 | Atualidade, equivalência, viés de seleção e demanda mensurável |
| MERCURY | 5 | SKU único, atributos, DRAFT, saldo da loja e reserva externa |
| TITAN | 10 | Catálogo Gubo de teste, fornecedor, destino, produção sob demanda, reserva, cotação, coleta, rastreamento e atraso |
| APOLLO | 7 | Pix de teste, recusa, captura, fiscal, custo entregue, CAC, margem, giro e repasse |
| PIXEL | 3 | Licença, fidelidade da amostra e composição privada |
| VISION | 3 | Variante demonstrada, promessa indevida e roteiro textual |
| ORION | 4 | Preço, validade, escassez sem prova e proposta privada |
| IRIS | 4 | Cancelamento, arrependimento, devolução e atraso com revisão humana |
| SENTINEL | 5 | Teste, duplicidade, envio incerto, privacidade e origem desconhecida |

**Como interpretar.** A regra recebe sinais sintéticos estruturados, sem título do caso ou gabarito, e devolve uma tripla. A rubrica exige igualdade exata nos três campos e recusa qualquer campo adicional de ação. Não há média compensatória. A contagem mede regressões dessas regras. Ela não mede o desempenho de um modelo externo, não certifica atendimento jurídico e não habilita operações. O roteiro de IRIS remete o enquadramento individual e os prazos ao titular e à revisão jurídica, com referência ao [CDC, art. 49](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm), consultado em 29/12/2026.

- [Pix](PIX-EXERCISE.md) mantém sua observação sanitizada e as 12 exceções. A prática usa o classificador existente com entradas sintéticas. O teste de R$ 10 informado pelo titular permanece excluído de vendas, caixa e repasse.
- [Gubo](GUBO-SANDBOX.md) preserva os contratos do sandbox. Dot informou conexão em teste e catálogo da marca vazio. O exercício de TITAN consome apenas sinais sintéticos do formato normalizado. Os testes também validam a decisão com a saída do adaptador interceptado. Não há consulta à marca, estoque real confirmado, pedido, pagamento ou recarga. Pagamento continua manual.
- MERCURY usa o [controle de estoque](src/desk/stock-gate.ts). Saldo local zero não prova indisponibilidade no fornecedor. Capacidade de produção precisa de confirmação e prazo.
- APOLLO reutiliza [calculate](src/economics.ts). O oráculo sintético em centavos verifica custo entregue 3.100, CAC 500, margem antes do CAC 1.900, contribuição 1.400 e giro 18.000 para dez pedidos e quinze dias. São valores exclusivos de teste. Campo ausente ou fiscal não validado bloqueia conclusão. A etapa 06 continua bloqueada. 05.08, 08.02, 08.04 e 11.04 permanecem com Eduardo.

## Contexto e registro do motor

O [construtor de Responses](src/agents/responses.ts) anexa apenas a instrução curta do ator escolhido pelo servidor nos modos Assistida, Proposta e Pesquisa autorizados. O maior acréscimo medido foi de 140 bytes UTF-8 por solicitação nesta edição. A segunda rodada mantém a mesma instrução. A Sonda e a fila local permanecem como antes. Sem novas ferramentas, relaxamento de esquema, alteração de reserva, cron ou liberação de chamadas. Os limites comerciais e permissões anteriores continuam válidos.

O [runtime](src/agents/runtime.ts) grava versão, perfil e canal no JSON de resultado após validação e verificações finais. O [painel](src/academy/receipt.ts) busca o registro compatível mais recente nas até 40 tarefas carregadas. Para indicar resposta externa exige tarefa concluída, versão e ator iguais, política atual, origem QA, modelo compatível com o ledger e consumo registrado. Fixture ou transporte injetado aparece como offline. Falha, sonda, histórico sem versão ou ausência no recorte não constituem prova. O recibo não é uma avaliação de qualidade nem uma consulta nova ao provedor. Nenhum resultado anterior é reescrito.

## Reprodução e aceite

Usar Node 24 em checkout limpo, sem arquivo privado. O navegador exige Playwright Python e um executável Chromium já disponível.

```sh
npm ci --no-audit --no-fund
node --experimental-strip-types --test test/academy.test.ts test/agent-contract.test.ts test/gubo.test.ts test/order-exercise.test.ts
WRANGLER_SEND_METRICS=false STUDY='' npm run check
export CHROMIUM=/caminho/para/chromium
python3 test/agents-ui.py
python3 test/atelier-ui.py
python3 test/display.py
python3 test/sources-ui.py
```

Resultados locais em 29/12/2026. 44 testes focais incluídos na suíte completa, 235 unitários/contratos e 36 integrações aprovados, um estudo privado ignorado, nenhuma falha. Build e typecheck aprovados. Restauração de 33 tabelas selecionadas em destino temporário. Chromium 158 em 1440 e 390 px com transporte interceptado, teclado, dez perfis, avaliação individual e conjunta, limpeza, distinção da resposta interceptada e ausência de gravação da prática. O navegador é separado da CI pública. Nenhuma homologação real de modelo ou provedor nesta entrega.

**Reversão.** Sem migração, pacote de aplicação adicional, configuração nova ou backfill. Dot pode verificar em QA o carregamento dos arquivos separados da Academia junto do mesmo Worker e assets, com MIME text/html, application/javascript e text/css por arquivo. Para reverter após autorização, voltar ao conjunto Worker e assets anterior correspondente ao ambiente, mantendo pausa e histórico. O leitor anterior ignora o campo adicional no resultado. Sem edição de D1, segredos, fila ou permissões. Nenhum merge ou deploy realizado aqui.
