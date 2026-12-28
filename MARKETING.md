# Estúdio de marketing · 008A.1

A 008A depende da 007A em `326d5f067a0da5df83dbb8cbb7a5839382985330`. O módulo abre em **Estúdio de marketing** ou `#marketing` após a autenticação do painel. Não houve escolha de marca, comprovação de demanda, homologação de produto ou autorização de gasto. Toda a coleção é demonstrativa.

## Reprodução

Em checkout limpo, com Node 24, Python 3.11+ e sem anexos ou configurações privadas, execute

```sh
unset STUDY
npm ci --no-audit --no-fund
npm run check
node tools/preview.mjs /tmp/dropAI-008A.html --marketing
```

Abra a cópia HTML no navegador com JavaScript habilitado. O arquivo é autocontido e de leitura. Permite testar filtros, formatos e simulações em memória. Fechar ou mudar de campanha descarta edições de simulação. Nenhuma alteração entra no histórico ou em uma decisão. A política CSP desabilita conexões e formulários. A prévia não inclui sessão, banco ou API do painel.

Em ambiente com Playwright Python e Chromium local, use os comandos abaixo. Se necessário, defina CHROMIUM com o caminho do executável. As capturas são opcionais e ficam fora do repositório.

```sh
PREVIEW_DIR=/tmp/capturas-008A python3 test/marketing.py /tmp/dropAI-008A.html
node tools/preview.mjs /tmp/dropAI-007A.html
python3 test/studio.py /tmp/dropAI-007A.html
python3 test/display.py
```

O workflow público usa checkout sem credenciais persistidas, Node 24, lockfile, runner padrão Ubuntu e `npm run check`. Não publica a aplicação. Os testes de navegador são separados da CI. O teste de integração usa Miniflare com chamadas externas bloqueadas, identidades sintéticas, D1 descartável, migrações 0001 a 0006, backup e restauração de 16 tabelas selecionadas. A reconciliação privada continua opcional.

## Roteiro de avaliação

1. Em **Criação**, alterne produto, conceito, formato e quadros. Os cartões alinham o mesmo dia das três marcas. O seletor de campanha identifica qual registro alimenta as outras abas. Mudar o formato de visualização preserva o formato original da revisão.
2. Em **Estratégia**, compare hipóteses de persona, problema, motivação, objeção, tom e mensagem. Véora organiza uma cena editorial, VINC·O um índice gráfico sem escala e Pompilu uma situação ilustrada e bem-humorada. Nenhum segmento real foi rastreado.
3. Em **Calendário**, filtre os 30 dias relativos por marca ou limpe os filtros para ver os 90 registros. Cada campanha aponta para a respectiva arte, roteiro e revisão. O dia representa ordem editorial, sem data de disparo ou cron. Os valores hipotéticos por campanha são alternativas independentes, sem soma de orçamento.
4. Em **Roteiro**, confira quatro quadros consecutivos, voz PT-BR, textos, enquadramentos e transições. Há nove ideias de 15, 30, 45 ou 60 segundos com variações para as marcas. O áudio é apenas direção escrita. Não há vídeo renderizado.
5. Em **Teste A/B**, compare o título original e uma pergunta. A composição, o canal, a janela, a audiência hipotética, a métrica, a chamada e os parâmetros financeiros são mantidos. A regra de sete dias, distribuição igual, mínimo de mil exposições por braço e intervalo de 95% é um desenho sintético. Antes de qualquer experimento válido, rever tamanho amostral, evento, denominador, poder e método estatístico. Não há resultados nem vencedor.
6. Em **Simulador**, altere os cenários ou esvazie uma entrada. O cálculo depende de todos os campos. Nenhum valor é atribuído ao custo real de um candidato.
7. Em **Revisão**, confira a composição original, o storyboard, o histórico, a triagem e as sete saídas. A prévia avulsa tem os botões de gravação bloqueados.

### Cobertura criativa

| Rascunho | Estudo 1 | Estudo 2 | Estudo 3 |
| --- | --- | --- | --- |
| Mala | Bagagem em camadas | Mapa de partida | Inventário de cores |
| Cabos | O fio da história | Mesa vista de cima | Contorno oculto |
| Rolo tira-pelos | Ritmo circular | Pausa no sofá | Estudo de padrões |

Cada produto percorre oito combinações de canal e formato por marca. Instagram usa Reels, Stories e carrossel. TikTok explora descoberta em vertical. Facebook usa feed e banner. Pesquisa e Shopping do Google são estruturas de texto e categoria com layouts de estudo. Não há feed comercial, URL de destino, lance, SDK, pixel, contato ou botão de compra.

Os desenhos de `src/studio/Art.tsx`, símbolos e tipografia da 007A são reutilizados por `src/marketing/Creative.tsx` com grafismos próprios. Ver [licenças tipográficas](FONT-LICENSES.md). As licenças dos pacotes React, React DOM, Scheduler e Lucide estão embutidas na prévia. Não há fotografias ou ativos de concorrentes. Para outra categoria, adicione um rascunho independente ao modelo, associe três ideias, motivos, ilustrações e falas, ajuste a rotação, incremente a revisão e cubra os novos identificadores em testes. Não altere o significado de uma versão já revisada.

## Modelo APOLLO

Valores BRL em centavos e taxas em pontos-base, de 0 a 10.000. CPM entre R$ 1 e R$ 10 mil. Custos e preço sintéticos entre R$ 0 e R$ 1 milhão por campo. Os cinco totais mensais são R$ 300, 500, 1.000, 2.000 e 5.000. O dia mostrado é a média mensal em 30 dias. Arredondamento positivo para o mais próximo, com meio para cima, em cada etapa. Os produtos das divisões usam BigInt. Divisão por zero ou equilíbrio impossível aparece como N/D. Campo ausente ou inválido bloqueia a projeção.

- Impressões = mídia × 1.000 / CPM. Cliques = impressões × CTR. Conversões = cliques × CVR. Contagens inteiras sucessivas. CPC = mídia / cliques. Um cliente novo por conversão. CAC total = (mídia + aquisição adicional por cliente × conversões) / conversões.
- A função calculate da 006A fornece a economia unitária com mídia por pedido zerada explicitamente. Aporte e dias de giro ficam fora deste recorte. Receita bruta = preço × pedidos. Receita líquida de reembolsos = receita efetiva unitária × pedidos. ROAS = receita efetiva / mídia.
- A contribuição anterior à mídia já desconta aquisição da mercadoria, frete, embalagem, processamento, tributos de entrada e venda, pagamento, plataforma, logística reversa, perda esperada por devolução e aquisição adicional de cliente. A mídia total é deduzida uma vez, mesmo com zero pedidos. Depois saem fixos e tributos sobre resultado positivo. Caixa mostra desembolsos modelados, sem modelar datas de recebimento. Reembolso reduz receita e não reaparece como custo.
- Pedidos de equilíbrio = teto de (fixos + mídia) / contribuição unitária pré-mídia positiva. ROAS de equilíbrio usa a receita desses pedidos e arredonda o múltiplo para cima em centésimos. O teto de mídia é a contribuição total menos fixos quando não negativa.
- `finance.ts` normaliza agregados sintéticos, sem visitantes. Meta, TikTok e Google Ads usam impressões, cliques ou centavos BRL. GA4 usa sessões. A chave inclui fonte, data civil ISO e ID DEMO. Repetições idênticas não somam de novo. Conflito de unidade ou valor, data impossível, dado não sintético ou campo adicional são recusados. Os exemplos não alimentam a projeção e não comprovam compatibilidade com APIs reais.

## Limites de segurança

O Worker aceita somente GET e as ações locais de POST em `/api/marketing?campaign=M8-A-01`, após validação de sessão. Origem e JSON seguem a barreira comum do Worker. O plano é reconstruído no servidor a partir da versão fixa e de um ID existente. Não há cadastro de texto livre, anexo, endereço, dados de identificação, ação de veiculação ou exportação.

- **Análise** requer administrador, controle sem pausa e os sete operadores habilitados. A equipe mantém os dez perfis. ATLAS, ORION, PIXEL, VISION, APOLLO, SENTINEL e NEXUS gravam tarefas locais concluídas, vínculos, memórias com expiração de 30 dias e auditoria no mesmo lote. A chave combina campanha e versão. O motor usa as tabelas e gatilhos existentes sem invocar a fila genérica, provedores ou cobrança.
- **Decisão** exige análise concluída, administrador e o vínculo verificado do titular da 006A. Metadados de certificado sintético existem somente no teste. Sem provisionamento de mTLS real. O servidor recusa campos extras, valores fora das listas fechadas, versão errada e conflitos de sequência. UUID repetido com o mesmo conteúdo não duplica registro. Solicitar alteração permite nova revisão. Aprovação e rejeição encerram a versão daquela campanha. O histórico mostra os últimos 100 registros do item e o calendário recebe a decisão atual.
- **Escopo** da aprovação se restringe ao rascunho editorial original. Licença ausente, aviso incorreto ou alegação sinalizada impedem sua aprovação. O bloqueio de veiculação é permanente na 008A, inclusive após aprovação de rascunho. Sem evidência comercial, sem autorização de produto, fornecedor, integração ou gasto. O registro usa pseudônimo do titular, data, decisão, motivo, comentário controlado e captura dos dados de versão. A tela apresenta BRT.
- **SENTINEL** usa padrões explícitos de texto para depoimentos, preço, escassez, resultados, especificações, marcas e dados pessoais. A verificação de origem compara metadados com a ficha local. Não verifica toda a arte ou a titularidade jurídica. Pode errar por excesso ou omissão. Alertas automatizados não substituem avaliação jurídica, de direitos e de evidências.

### Referências documentais consultadas em 28/12/2026

- [CDC, arts. 36 a 38](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm) · identificação, veracidade e sustentação de alegações.
- [Código do CONAR, art. 27](https://www.conar.org.br/pdf/codigo-conar-2021_6pv.pdf#page=13) e [decisão sobre apresentação e testemunhais](https://www.conar.org.br/decisoes/7354) · atenção à apresentação verdadeira.
- [LGPD, art. 6º](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) · finalidade e necessidade. O protótipo foi desenhado sem coleta de dados de público.

## Reversão

Sem merge, basta descartar a prévia e manter a branch separada. Para conferência use outro checkout do pai do PR. Em reversão futura, reverta o commit por PR, preservando a tabela aditiva marketing_reviews e os registros de tasks, transitions, memory e activity. A versão anterior ignora a nova tabela. Nada exige apagar histórico, alterar cron ou aplicar banco remoto.
