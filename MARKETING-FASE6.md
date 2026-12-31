# Fase 6 · Marketing orgânico

Módulo local `src/agents/organic-marketing.ts`, com testes em `test/organic-marketing.test.ts`.
Não está ligado ao painel nem ao Worker. Não chama IA, redes sociais, Shopify ou fornecedores.

Ver a saída completa em JSON:

```sh
node --experimental-strip-types tools/organic-marketing.ts
node --experimental-strip-types --test test/organic-marketing.test.ts
```

- **ORION:** `generateOrganicDraft` gera legenda em pt-BR, hashtags, preço com aviso de frete, link UTM, briefing do PIXEL e roteiro do VISION para os três produtos de lançamento. Somente ORION pode gerar; a pausa global bloqueia.
- **Aprovação:** `requestPublication` coloca o pedido na fila do titular e registra na auditoria. O resumo inclui uma impressão digital do conteúdo, então um texto alterado gera outro pedido. Nada é executado.
- **UTM:** `buildUtm` aceita somente caminhos públicos da loja e canais orgânicos. `readUtm` valida links existentes. Dados pessoais são recusados.
- **Calendário:** `organicCalendar` monta 13 publicações principais em 30 dias, nas segundas, quartas e sextas, contando o dia 1 como segunda-feira.
- **Cupom:** `launchCouponProposal` propõe BEMVINDO5, 5% na primeira compra, somente para caixas e linha. Recalcula pela APOLLO com NF de 4% nos planos Advanced e Basic. Exige margem de pelo menos 10% da receita com frete em todos os cenários. Não cria cupom.
- **Aquisição:** `acquisitionCeiling` usa o pior cenário de pagamento e região e preserva 10% de margem. O valor autorizado para anúncios continua R$ 0.
- **Métricas:** `marketingKpis` devolve nulo quando o denominador é zero e alerta qualquer gasto.
- **Mensagens:** `customerMessageDraft` gera rascunhos de e-mail e WhatsApp. Marketing exige consentimento e inclui opção de descadastro.

Orçamento aprovado: R$ 100 por mês, sendo R$ 80 de reserva, R$ 20 para devoluções e R$ 0 para anúncios.
Se o domínio da loja mudar, atualize `STORE_ORIGIN`.
