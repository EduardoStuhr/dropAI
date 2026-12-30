# Atendimento e incidentes · QA privado · edição 1

Dependência do [PR #44](https://github.com/EduardoStuhr/dropAI/pull/44), pai `36211a20158bf5e7d5a7bc54602dce16545e57b5`. O código precisa de auditoria separada. Não está disponível no QA do #43. Um artefato sem tráfego não comprova publicação. **NO-GO** para operação comercial.

## O que o titular pode conferir após homologação

Em **Pedidos → Atendimento e incidentes → Abrir plano privado**, selecionar um dos nove assuntos. A abertura é manual. O módulo não consulta pedidos, contatos, gateway, loja, rastreador ou fornecedores. O relatório fica no fim do plano e pode mostrar apenas perfis com alertas ou os dez perfis.

| Roteiro | Provas necessárias e ponto de parada |
|---|---|
| Pedido e pagamento | Separar teste, evento único, captura, conciliação, variante, destino e estoque. Sem prova, nenhum encaminhamento. |
| Rastreio | Correlacionar volume, serviço, coleta e sequência da transportadora. Etiqueta não comprova postagem. |
| Atraso e entrega contestada | Confrontar janela informada, último evento e divergência. Escalar ao titular sem prometer prazo ou reenvio. |
| Cancelamento | Separar pedido, confirmação na origem e efeito financeiro. Após despacho, avaliar reversa. |
| Arrependimento, troca e reversa | Preservar data da solicitação, definir regra aplicável com revisão humana, separar coleta, recebimento, inspeção, estoque e tratamento financeiro. |
| Cobrança e disputa | Conferir captura, saldo remanescente, estornos e crédito na mesma moeda. Bloquear repetição diante de incerteza. |
| Duplicidade | Preservar a primeira decisão, correlacionar a chave e reconciliar no responsável único pelo fulfillment. |
| Privacidade | Exigir canal autenticado, finalidade, base de tratamento e consentimento quando aplicável. |
| Identificação, termos e comunicações | Identificação fiscal, contato, termos, aviso legal, remetente e comprovação independente de recebimento permanecem pendentes. |

São orientações internas para revisão. IRIS prepara as respostas, TITAN organiza as conferências logísticas, APOLLO exige lastro financeiro e SENTINEL aponta motivos de interrupção. NEXUS indica, em ordem, um perfil desligado, uma revisão retirada ou a próxima revisão pendente. A etapa de estoque reaproveita MERCURY. A leitura completa do procedimento não comprova um caso. Tudo é calculado por regras locais a cada consulta. Não são criadas tarefas de execução ou mensagens.

A minuta de política e o texto de atendimento têm edição fixa. É possível escolher tom direto ou acolhedor e guardar a composição privada. Uma edição de conteúdo exige nova versão do catálogo. Não há texto livre, destinatário, endereço, identificador fiscal, código de rastreio ou botão de envio. O controle de arquivamento não apaga o histórico. A API não representa aprovação, publicação, notificação ou transação. Nenhum texto constitui parecer jurídico.

## Provas e fronteiras das etapas 2–9

- **2 · Financeiro.** O exercício Pix exibe a confirmação de teste da transação e o aviso de que nenhum pagamento foi processado. Rótulos de tela não demonstram débito, crédito, repasse ou receita. Manter o caso fora da reconciliação de vendas. A planilha de repasse do #44 permanece separada.
- **3 · Loja.** Uma tarifa de frete configurada na loja não é cotação do fornecedor. Rascunho, tema privado e imagem conceitual não comprovam publicação, fidelidade do produto, preço ou disponibilidade. Não há inspeção remota nem importação dessas configurações.
- **4 · Logística.** Roteiros e requisitos não recebem dados de comprador. Quantidade de pedidos N/D. Estoque, postagem, rastreio, reversa e reembolso dependem de prova independente.
- **5 · Agentes.** O relatório considera somente tarefas da política vigente. A classificação de conclusão externa requer aprovação técnica, origem QA, perfil, execução, modelo e recibo com uso positivo compatíveis. Assistida exige as duas rodadas. Uma sonda sem canal da skill permanece sem comprovação nessa classificação. Respostas offline são separadas das tarefas locais. Registros do acervo de laboratório ficam fora. Falhas são históricas. Pendências e vencimentos podem coincidir.
- **6 · Marketing.** Atendimento não autoriza divulgação ou captação. A timeline de envio não comprova entrega na caixa postal ou consentimento.
- **7 · Fiscal e jurídico.** Minutas pendem de revisão do titular e dos profissionais responsáveis. Nenhum cadastro alterado.
- **8 · Sistema.** O relatório usa o dia BRT do ledger e mostra por perfil consumo estimado, reservas em aberto e limite cadastrado, em micros de USD convertidos para exibição. Inclui tentativas e conserva o débito de todas as linhas do dia. Uma tarefa assistida pode ter dois lançamentos. Sem saldo inferido, edição de verba, cron ou alertas enviados. O #44 continua sendo a visão de limites globais.
- **9 · Lançamento.** Sem autorização. Os 120 itens de [plan.ts](src/readiness/plan.ts) e as quatro decisões conjuntas estão preservados.

## Contrato e ensaio

`GET /api/service-plan` exige QA, Access do titular, sessão Admin, sem query string. Até 60 consultas por minuto. `POST` exige também mesma origem, JSON fechado e até 20 tentativas por minuto. Campos permitidos são id UUID, edition, topic, version, action e voice. Gravação exige controle íntegro, sem pausa e agenda desligada. Durante a pausa só é possível consultar ou arquivar uma versão salva. Arquivar mantém o histórico.

Cada decisão usa controle de versão e inserção condicional em `records`, prefixo `qa/service/1/`. No máximo 40 transições por tema, reservando a última para arquivamento. Repetir exatamente o mesmo ID e conteúdo não grava de novo. Alteração concorrente ou ID divergente exige recarregar o plano. Os registros guardam apenas códigos, versão, instante e papel. A leitura valida a cadeia antes de reconstruir a projeção. Não há migração, seed ou escrita no ledger, na fila ou na memória.

Com Node 24 em checkout limpo, sem estudo privado e sem chaves de provedores:

```sh
npm ci --no-audit --no-fund
node --experimental-strip-types --test test/service-plan.test.ts test/service-panel.test.ts
WRANGLER_SEND_METRICS=false STUDY='' npm run check
```

O teste HTTP/D1 local cobre Access, sessão, CSRF, rejeição de ações e repetição idempotente. A CI em runner público usa Chrome em 390 e 1440 px, respostas locais interceptadas e conexões bloqueadas. Não é homologação do ambiente remoto.

**Reversão.** Nenhuma intervenção é necessária no ambiente atual. Se futuramente houver autorização e instalação, restaurar o par Worker e assets anteriormente aprovado, sem excluir registros ou modificar segredos, permissões ou gates. Validar MIME de HTML, JavaScript e CSS por arquivo. Conferir status da pausa e agenda, versões e histórico. Não promover um artefato recusado.

## Pesquisa com limite rígido · proposta sem ativação

O [cálculo atual](RESEARCH-NEXT.md) e a função [quote](src/agents/responses.ts) reservam 230.600 micros por lote padrão, acima de 150.000 diários. Mesmo uma ação com a mesma proteção de entrada e saída excede esse teto. Um limite de chamadas ou a média observada não limita sozinho a cobrança. Manter pesquisa externa bloqueada, sem redução da reserva.

O único caminho aqui com garantia de **zero chamadas faturáveis adicionais** é análise determinística do acervo válido. Para a próxima revisão técnica:

1. ATLAS seleciona só lotes com recibo íntegro, data vigente e citação da linha. Reutilizar a triagem do #44. Na ausência de fonte, encerrar em N/D.
2. MERCURY e TITAN cruzam SKU exato e variante com fontes independentes autorizadas já armazenadas. Mesma URL em dois registros continua uma única origem. Não baixar páginas, redirecionar ou usar o modelo como fonte.
3. APOLLO reutiliza a análise anterior se os dados coincidirem. Rejeitar lote vencido ou divergente. NEXUS conserva os bloqueios e a decisão humana.
4. Testar com transporte que falha em qualquer saída e comparar ledger e quota de chamadas antes e depois. Se for preciso descobrir nova fonte, interromper. Sem serviço adicional ou garantia comprovada do total faturável, não há proposta segura de nova busca web dentro do padrão.
