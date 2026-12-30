# Plano operacional privado · edição 1

Incremento sobre [#43](https://github.com/EduardoStuhr/dropAI/pull/43), pai `afd79296bbee6667d8c04a11a1f25ba43b745d40`. Parecer inicial **NO-GO**. Esta entrega não altera a configuração dos ambientes.

## Primeira leitura em QA após auditoria

1. Em Prontidão → Plano operacional, conferir data BRT, pausa, agenda, uso estimado, reservas, limite de chamadas e pendências. A leitura e o download TXT funcionam com a fila pausada. O botão consulta novamente o servidor e gera o arquivo no navegador. Guardar a lista em local privado.
2. Em Equipe, filtrar as fichas por perfil, nome, fornecedor, SKU ou lacuna. A fonte continua na tarefa original. A ficha usa até 200 lotes recentes, recorte de 24 horas e até 60 cartões na apresentação. Um lote expirado permanece no histórico. Ausência no recorte não prova ausência de mercado.
3. Para uma revisão autorizada separadamente, selecionar a tarefa original de Pesquisa concluída e confirmar **Encaminhar lote · seis análises locais**. Exige QA, sessão Admin, titular Access, origem válida, pausa desativada, agenda desligada e os seis perfis habilitados. Não habilitar web ou fornecedores. Nenhum teste desta entrega precisa reabrir QA.
4. Conferir os resultados históricos pela tarefa de origem e posição aceita. ATLAS conta citações, MERCURY exige variante, TITAN verifica lacunas de fornecimento, APOLLO separa varejo e aquisição, SENTINEL sinaliza conflitos e NEXUS retém a decisão. Análises por regras, sem inferência de modelo, fila de despacho ou consulta a páginas. O resultado permanece `sem_prova`.

## Reuso e validade

- `POST /api/engine` recebe somente `op=routeResearch`, UUID da ação e `sourceId` da tarefa. Revalida política, recibo do ledger, origem, datas, campos, citações e operadores. O novo contrato de TITAN exige nome literal no início de cada trecho. Preserva `NAME_UNCITED` e o vínculo por linha. Nenhum reprocessamento de texto rejeitado.
- Havendo uma revisão individual de APOLLO do #43, a composição confere autor, tipo, política, conclusão, data e reprodução exata dos itens financeiros a partir do lote. SENTINEL referencia a tarefa anterior e a de TITAN. Só cinco novos recibos são gravados. Duas revisões prévias válidas em dois lotes distintos geram no máximo dez novos recibos. Sem revisão prévia, são seis por lote. Divergência ou ambiguidade bloqueia o grupo.
- Um único INSERT condicionado ao estado observado grava o conjunto restante. Concorrência entre os dois caminhos pode devolver 409. Reconsultar o histórico antes de decidir sobre uma nova confirmação manual. Repetições não debitam consumo nem duplicam análises. Nunca há nova linha de ledger, chamada de modelo ou envio a fornecedor neste fluxo. Histórico sem renovação de validade.
- A ficha confronta SKU e URL exatos com o diário revisado e compartilhado em BRL. Sem correspondência única, evidência vigente ou com conflito, o vínculo fica N/D. O rascunho exige o mesmo retrato, variante e janela válida de até 15 minutos. A mesma página transcrita duas vezes não é validação independente. Domínios distintos também não bastam. Falta conferir fonte primária, identidade física, titularidade, preço aplicável, serviço e condições. Sem SKU, não vincular por semelhança. Sem cotação, margem N/D.

## Limite financeiro

O painel usa o menor limite aplicável, com teto padrão de US$ 0,15 por dia, US$ 4,50 no mês e até 40 chamadas diárias. Deduz estimativas e reservas em aberto. Uma sessão temporária não amplia esse indicador. Esgotar chamadas bloqueia novas consultas mesmo com saldo monetário.

A reserva existente para lote web Luna com 800 tokens de saída é US$ 0,230600. O cálculo em micros inclui 210000 de entrada, 600 de saída e 20000 para duas ações. É uma proteção anterior à execução, não a fatura. Não cabe no teto diário padrão. Não projetar limite futuro a partir de uma consulta barata. O número de chamadas de ferramenta e o tamanho do contexto de busca isoladamente não demonstram teto para todo o consumo faturável. Antes de qualquer ajuste exigir contrato verificável de consumo total, tarifa, cache, ações, falhas e ausência de fallback mais caro. Não há troca de modelo, tier ou redução da reserva. O caminho disponível é pesquisar e revisar os lotes já retidos a custo incremental de API zero.

Referências técnicas consultadas em 29/12/2026 — [busca web](https://developers.openai.com/api/docs/guides/tools-web-search), [modelo](https://developers.openai.com/api/docs/models/gpt-6-luna), [preços](https://developers.openai.com/api/docs/pricing) e [cache](https://developers.openai.com/api/docs/guides/prompt-caching). Não comprovam condições da conta.

## Nove frentes e critérios de saída

Os 120 enunciados da edição 1 estão em [plan.ts](src/readiness/plan.ts). Responsáveis e provas necessárias orientam a conferência. Nenhum item nasce aprovado. Leitura registrada é um evento do titular. 05.08, 08.02, 08.04 e 11.04 permanecem exclusivos da decisão conjunta e bloqueados na API.

| Frente | Capacidade disponível | Prova que falta ou decisão necessária |
|---|---|---|
| 1. Fornecedores e produtos | Triagem por origem e variante, diário, alertas | ATLAS e TITAN exigem documento primário e variante. Seguir 1.4 disponibilidade, 1.5 aquisição, 1.6 frete, 1.7 políticas, 1.8 ficha, 1.9 mapeamento e 1.10 monitoramento. Para 1.11 exigir justificativa do agente e autorização expressa antes de comprar amostra. |
| 2. Financeiro | APOLLO confere um repasse manual por gateway e período | Contrato, extrato, liquidação e faturas. Distinguir promoção temporária, mensalidade normal, tarifa Shopify e tarifa efetiva do gateway. Tarifa pública é referência. Pedido de teste pago não entra em vendas, receita, margem ou repasse comprovado. |
| 3. Loja | Rascunhos e leitura de catálogo | MERCURY e PIXEL conferem identidade, direitos, conteúdo, celular, domínio, checkout e versões públicas de cada política. Conferir termos, contato, aviso legal e regra de retorno separadamente. |
| 4. Logística | Frescor do retrato, alterações pendentes e procedimentos revisados | TITAN e IRIS exigem validação de variante, endereço, autorização, idempotência, fulfillment único, rastreio, atraso, reversa e conciliação. Contagem de pedidos N/D nesta visão. |
| 5. Agentes | Seis leituras locais e alertas na abertura | NEXUS e SENTINEL exigem autorização, escopo, métricas de falha e parada antes de programar rotinas dos dez perfis. |
| 6. Marketing | Briefs privados | ORION, PIXEL e VISION exigem comprovação de alegações, direitos e decisões conjuntas de divulgação e peças. |
| 7. Fiscal e jurídico | Critérios de revisão | Titular e profissionais habilitados devem verificar enquadramento, emissão, privacidade e obrigações de consumo. |
| 8. Sistema | Consulta QA, histórico e bloqueios | SENTINEL exige revisão de acesso, restauração, observabilidade, limites e rollback antes de produção. |
| 9. Lançamento | NO-GO fixo | Eduardo e Dot exigem evidência atual de todas as dependências e decisão separada. Nenhuma rota de liberação. |

Rascunho financeiro no navegador em centavos BRL. Repasse esperado = bruto liquidado + liberações − taxas debitadas − reembolsos − contestações distintas − retenções novas. Diferença = recebido − esperado. Insumos ausentes deixam o cálculo N/D. Evitar dupla contagem de taxas em faturas separadas. Igualdade aritmética não certifica recebimento, lucro nem capital de giro. Não inserir dados pessoais.

## Reprodução e reversão

Node 24 em checkout limpo, sem arquivo privado ou chaves de provedores.

```sh
npm ci --no-audit --no-fund
node --experimental-strip-types --test test/research-step1.test.ts test/plan.test.ts test/atlas-output.test.ts
WRANGLER_SEND_METRICS=false STUDY='' npm run check
```

A validação local desta revisão passou com 325 testes unitários e de contrato, 39 de integração, um estudo privado ignorado e zero falhas. Inclui duas revisões sintéticas prévias, corrida entre caminhos, adulteração, citação ausente, expiração, pausa, permissão, rollback por falha de gravação e restauração local de 33 tabelas. O teste HTTP cobre sessão, Access e origem do plano. O teste de layout usa Chrome quando instalado. A CI pública registra a execução do navegador separadamente. Nenhuma evidência de homologação remota decorre desses testes.

Sem migração ou seed. GET e POST em `/api/plan` restritos ao titular QA. Até 60 leituras e 20 escritas por minuto. Eventos em `records` sob `qa/plan/1/`, com UUID e versão por item, até 50 transições. Reabrir é permitido durante pausa. A leitura não habilita ações. Uma revisão conjunta ou comercial não é representável. A coleta de alertas ocorre sob consulta, sem agendamento ou mensagens.

Para auditoria de QA posterior, conferir backup restaurável e versão, gates OFF, agenda desligada, pausa e ledger antes e depois. Manter assets com MIME por arquivo `text/html`, `application/javascript` e `text/css`. Para reverter, restaurar o código e os assets do #43 juntos, preservando tarefas, diário, ledger, ponteiros e eventos. O #43 não reconhece a deduplicação entre caminhos novos. Durante reversão manter pausa e não repetir revisões individuais dos lotes encaminhados. Não apagar tabelas ou eventos.
