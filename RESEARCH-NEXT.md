# Etapa 1 · decisões técnicas após a correção de citações

Planejamento separado da entrega funcional. Preserva a numeração do TXT. Não altera 1.1 e 1.11. Não há ampliação de permissões, verba ou escopos. O responsável pela pesquisa é o agente no DropAI. Dot coordena, audita e homologa.

## Capacidade segura

Em 29/12/2026 o [guia de busca](https://developers.openai.com/api/docs/guides/tools-web-search) informa janela de busca de 128 mil tokens. Não encontrei garantia de que esse valor seja teto de todo input faturável acumulado pelo modelo numa resposta. O parâmetro return_token_budget não permite fixar um total numérico e não cobre busca sem raciocínio. A [página Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) informa contexto de 1.050.000 tokens. A [tabela de preços](https://developers.openai.com/api/docs/pricing/) cobra buscas e tokens.

| Reserva Standard conservadora | Micros USD |
|---|---:|
| 1.050.000 de entrada a 0,20 por token | 210.000 |
| 800 de saída a 0,75 por token | 600 |
| Duas ações a 10.000 cada | 20.000 |
| Total prévio por lote | 230.600 |

Com o padrão diário de 150.000 micros o lote segue bloqueado. Mesmo reduzir para uma ação só deixaria 220.600 micros. Não extrapolar um único ensaio barato, reduzir a proteção de entrada ou reservar contabilizando só saídas. Para duas ações e 800 tokens de saída caberem no dia inteiro sem outro uso seria necessário garantir no máximo 647.000 tokens de entrada faturável no total, nas tarifas assumidas. Qualquer consumo prévio reduz esse limite. A conta não comprova que seja possível impor esse teto ao serviço.

**Caminho futuro.** Exigir documentação vinculante de limite total por resposta ou separar recuperação pública e inferência. Na segunda opção, um conector oficial de leitura de catálogo ou feed deve ter origem fixa, licença, custo e quota verificados, limites de bytes, redirecionamento proibido e proveniência por registro. O agente selecionaria um tema permitido, consultaria o conector e analisaria os campos sanitizados localmente. Qualquer inferência adicional sem web exigiria limite de entrada verificável antes da reserva e autorização específica. Rejeitar referência sem associação determinística ao registro recuperado. Nenhum conector novo foi ativado. Hoje pode-se reaproveitar evidência válida e executar a revisão local de APOLLO sem custo de modelo.

No relato de 35 chamadas e US$ 0,052393 contabilizados no dia, havia cinco chamadas por contagem e US$ 0,947607 dentro do teto temporário total. Caberiam quatro reservas integrais antes dos demais limites. Recalcular em cada liquidação. Mesmo no melhor caso de cinco lotes de quatro linhas seriam 20 observações brutas, antes de descartes e deduplicação. Não prometer 50 produtos. Expiração BRT e pausa permanecem obrigatórias. Não transportar saldo temporário para o dia seguinte.

## Sequência após o aceite de uma linha real

**1.2 a 1.4** · Manter os itens originais. Para avançar na coleta, medir por tema as citações aceitas por ação e o custo por observação nova. Se não houver observação nova, indicar N/D. Reutilizar fichas vigentes. ATLAS pesquisa fontes, MERCURY confere produto e variante, TITAN verifica fornecimento. Não usar listas manuais para completar a meta.

| Item do TXT | Próximo incremento técnico | Critério mínimo |
|---|---|---|
| 1.5 Custo | APOLLO discrimina aquisição, embalagem, tributos, taxas e reversa por variante | Fonte vigente e unidade coerente para cada componente. Ausência bloqueia margem |
| 1.6 Frete | TITAN registra serviço, região, origem, prazo e validade de cotação autorizada | Mesma variante e quantidade. Isolar teste de valor comercial |
| 1.7 Políticas | IRIS e SENTINEL conferem devoluções, atendimento, direitos e conflitos | Documento datado e revisão humana. Sem aprovação jurídica automática |
| 1.8 Ficha e shortlist | MERCURY e NEXUS revalidam referências na seleção | Histórico preservado. Rejeição, contradição ou expiração bloqueiam promoção |
| 1.9 Shopify mapping | MERCURY propõe vínculo com rascunho existente somente por leitura | SKU e variante exatos, sem escrita, estoque ou publicação |
| 1.10 Monitoramento | SENTINEL lista fontes vencidas, alterações e duplicidade no painel | Primeiro sob consulta manual, sem cron, recarga ou chamada comercial |

Os critérios são dependências futuras. Não representam homologação, autorização de execução, seleção de fornecedor ou decisão de venda.
