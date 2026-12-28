# Motor de agentes do dropAI

> **05B.1** • Consulte [ativação manual, conectividade e limites](ACTIVATION.md) antes de usar o motor. A nova autorização por etapa e os bloqueios de QA prevalecem sobre as orientações anteriores.

## Antes de começar

Use um Worker, um D1 e uma senha exclusivos para avaliação. O código público não deve receber bases, dados de clientes, capturas privadas, domínios de instalação, IDs, exportações ou chaves. Recomenda-se tornar o repositório privado antes de compartilhar informações estratégicas.

1. Siga o README para instalar e importar a pesquisa. No banco local descartável, use 0001, 0002, 0003 e 0004 nessa ordem. Para testes com dados sintéticos use npm run check, sem importação privada. Em um banco existente, confirme primeiro as tabelas e o histórico de migrações. Use uma cópia privada de wrangler.toml com o nome e o identificador corretos do ambiente. Em QA use credenciais distintas.
2. Entre como administrador e abra Central de agentes. Em Equipe e chat, selecione NEXUS, marque Fluxo de 7 etapas, escolha Regras locais e peça uma análise de um ID da base. A primeira tarefa elegível é processada no envio. Em Tarefas, use Processar próxima ou deixe o Cron avançar. Prioridade 3 vence a 1. Uma tarefa mais antiga pode ser processada primeiro.
3. Confira histórico, memória, comunicação, relatórios e aprovações. Acesso de leitura pode consultar todo o conteúdo privado, inclusive conversas e custos. Somente administradores podem gravar. A interface se atualiza em 30 segundos. Consulte tarefas anteriores pela paginação.
4. A agenda empresarial inicia desligada. Interromper impede novas etapas, inclusive manuais. Uma solicitação já transmitida pode ser concluída e cobrada. Desligar a agenda suspende os lotes diários e preserva tarefas manuais. Desabilitar um agente impede novas execuções dele. Dependências já criadas aguardam até cancelamento, reativação ou vencimento.

## Arquitetura

O Worker entrega React, autenticação, integrações e Cron em uma origem. O D1 persiste uma fila pequena. O caminho POST /api/engine exige sessão Admin, JSON e origem exata. GET /api/engine aceita actor e before, com 40 tarefas por página. Escritas de controle em /api/control e revisões de relatórios em /api/decision. O endpoint /api/ai foi fechado para impedir chamadas fora do livro de despesas. Os quatro perfis originais continuam disponíveis na seção de análises anteriores, inclusive o feed HTTPS autorizado.

- team.ts guarda instruções, tabelas permitidas, análises locais e grade. Ações locais são regras sobre dados importados. Produtos usam Pnn. Sem produto indicado, as funções que precisam dele explicitam o exemplo P01. APOLLO aplica finance a hipóteses locais. Não extrapole esses números para um produto encontrado na web sem uma ficha de custos correspondente.
- engine.ts gerencia uma fila por ambiente. A chave da solicitação e o índice da etapa evitam duplicação. NEXUS planeja, ATLAS pesquisa, MERCURY compara, TITAN verifica fornecimento, APOLLO calcula, SENTINEL revisa e NEXUS consolida. O grafo é fixo e acíclico. O modelo pode recomendar prioridades em texto, sem criar chamadas ou permissões por conta própria. Identificadores dos pais, remetente, artefatos e transições formam as mensagens.
- Cada disparo de cinco minutos reivindica até uma tarefa com UPDATE condicional e exclusão global. A ocupação expira em 90 segundos. Prazo de 24 horas a partir da data prevista. Até três tentativas para erros locais, com espera crescente. Chamadas com reserva incerta nunca são repetidas automaticamente. Falha ou cancelamento invalida dependentes em varreduras sucessivas. O histórico de transições fica no D1.
- Horários em Brasília, UTC−03 fixo. Rever se houver volta de horário de verão. De 06h a 08h, ATLAS, MERCURY, TITAN, APOLLO e NEXUS em intervalos de meia hora. Às 08h30, ORION, PIXEL e VISION ficam elegíveis no mesmo grupo, processados em série. Às 09h, SENTINEL. Às 09h15, relatório NEXUS. IRIS é manual por padrão. O intervalo em dias usa o dia civil contado desde 1970, módulo frequência. Horários anteriores à primeira ativação são ignorados. A grade é materializada uma vez por dia. Mudanças valem para lotes futuros.
- A memória retém origem, data, confiança e vencimento lógico. Quatro registros do agente e dois comuns entram no contexto, junto a entregas anteriores limitadas e até 2.400 caracteres de referência local. Feedback por 90 dias, resultados por 30 e erros técnicos por um. Relatórios geram memória comum e solicitação de revisão. A expiração exclui do contexto e não apaga o histórico. Definir retenção antes de tratar dados pessoais.
- provider.ts usa Responses, store desativado, prazo de 45 segundos e até uma busca nativa por tarefa elegível. Só ATLAS, TITAN, MERCURY e ORION pesquisam. Web exige citação HTTPS com trecho, data e ressalva. A ferramenta não garante que a fonte seja correta. Verifique cada afirmação e URL. O sistema não visita URLs arbitrárias da saída. Texto, memória e páginas são tratados como conteúdo não confiável. O modelo não recebe credenciais, SQL livre, shell, e-mail, escrita Shopify nem alteração de política. Não incluir PII no chat ou feed. A redução de contexto e filtros de padrões não substituem revisão de privacidade.

O SDK de Agents e Durable Objects são opções para sessões interativas longas. Workflows pode substituir a recuperação manual em fluxos maiores. Queues passa a fazer sentido com vários consumidores. Por ora o D1 evita um segundo estado distribuído e simplifica as reservas. MCP não foi ligado a servidores externos. O contrato WorkersAIAdapter é somente um ponto de expansão, sem binding, fallback nem consumo de neurônios. Marketing, arte, vídeo e atendimento geram rascunhos ou instruções. Nenhum canal de publicação, geração de mídia ou atendimento ao vivo está ligado.

## Evidência comercial 005A

A execução de ATLAS, MERCURY, TITAN, APOLLO, NEXUS e SENTINEL grava procedência, ressalvas e dependências no resultado da tarefa. A tela de resultado expõe essas distinções. A disponibilidade de um retrato não atribui preços ou estoque a produtos do estudo. O fluxo não transfere o catálogo ao modelo. Os conectores de pesquisa e fornecimento desta etapa são contratos locais com fixtures, sem transporte. Os modos de IA herdados permanecem sujeitos a todos os limites anteriores. Consulte [política comercial](COMMERCIAL.md).

## Ativação controlada

As instruções a seguir são referência para outra etapa autorizada. Na 005A mantenha integrações desligadas, sem gastos, sem alterar limites, agendas ou ambientes publicados.

Revogue credenciais divulgadas. O proprietário deve criar uma chave restrita em um projeto separado e autorizá-la apenas para o necessário. No painel Cloudflare, abra Workers & Pages, selecione o Worker de avaliação, Settings, Variables and Secrets, Add, tipo Secret, nome OPENAI_API_KEY, cole no campo protegido e publique. Não use a chave em conversa, issue, Git, terminal compartilhado ou variável VITE. Somente após validação e aprovação, repita com outra credencial no Worker estável. Considere que a consulta e os excertos podem ser processados externamente mesmo com store desativado.

| Variável | Política |
| --- | --- |
| MAX_LEVEL | 1 por padrão. Teto 2 para QA. Selecione o nível efetivo em Configurações. Nível 3 requer aprovação individual de IA. 4 e 5 indisponíveis. |
| AI_ENABLED | Somente true habilita o provedor. |
| OPENAI_MODEL | gpt-6-luna por padrão. Substituição manual em Agenda. |
| AI_REPORT_MODEL | Opcional, precede o perfil somente nos relatórios. |
| OPENAI_MAX_OUTPUT_TOKENS | 800 por padrão, entre 128 e 3.000. |
| AI_DAILY_BUDGET, AI_MONTHLY_BUDGET | USD decimais, inicialmente zero. Valores superiores a mil são bloqueados. |
| AI_MAX_CALLS_PER_DAY | Zero até autorização, máximo 200. |
| AI_TASK_USD, AI_RUN_USD, AI_MODEL_USD | Por tarefa, lote e modelo/dia. Herdam o teto diário se omitidos. |
| AI_WEB_ENABLED, AI_WEB_USD | Exigem true e teto diário específico em USD. Incluem a tarefa inteira com busca. |
| AI_BRL_PER_USD | Cotação informada pelo proprietário. Sem câmbio, a conversão fica pendente. |

AI_MODEL e AI_DAILY_CALLS antigos não são reaproveitados. Migre manualmente para OPENAI_MODEL e AI_MAX_CALLS_PER_DAY. Antes de elevar níveis, cancele lotes indesejados e mantenha a agenda desligada. O painel Consumo requer limites globais em USD e chamadas. A aba Agenda requer teto por agente. Sem os dois, nada é enviado. O servidor sempre impõe o menor teto. Os valores devem ser definidos pelo proprietário.

Para o primeiro teste autorizado, use nível 2, um objetivo sem dados pessoais, NEXUS, Fluxo de 7 etapas e OpenAI + web. São até sete chamadas e três buscas nesse fluxo. Não use a agenda durante a validação. Acompanhe Tarefas e Consumo, abra as citações, compare com o uso do projeto OpenAI e registre duração, erros e limitações. Corrija configuração e use Reavaliar somente para espera de integração. Se a tarefa falhou com reserva incerta, confira a fatura antes de criar outra. O diagnóstico reflete a última tentativa, sem sondagem paga. Uma chave presente não prova conectividade.

## Orçamento e escolha de modelo

Referência em USD por milhão de tokens padrão. Luna custa 0,10 de entrada e 0,50 de saída em contexto curto. É a primeira opção para classificação, síntese e tarefas repetitivas. Terra custa 1,00 e 5,00 respectivamente. É candidato para revisão de análises complexas e consolidação, sob escolha explícita. Ambos oferecem ferramentas e respostas estruturadas segundo o catálogo. Esta implementação valida o envelope, as citações e o uso, com parecer em texto livre. Velocidade, qualidade e acesso por projeto não foram medidos ao vivo. Faça um comparativo de precisão de fontes e latência antes de trocar o padrão.

O razão usa microdólares inteiros. Um INSERT condicional verifica simultaneamente os tetos de tarefa, dia, mês, agente, modelo, lote, ferramenta, quantidade, nível, pausa e autorização. Cada tarefa só pode reservar uma vez. Tokens reportados reconciliam pela tarifa conservadora de contexto longo, sem desconto de cache. Luna usa 0,20 e 0,75, Terra 2,00 e 7,50. Busca custa US$ 0,01 mais tokens. Sem web, a reserva considera bytes de entrada e folga para o protocolo. Com web, considera até 1.050.000 tokens de contexto. Uma busca Luna com saída máxima de 800 reserva US$ 0,22060, mesmo que a execução custe menos. Teto insuficiente bloqueia a solicitação. Consumo ambíguo permanece reservado. Não libere reservas sem conciliação independente. A fatura do provedor prevalece. Alterações tarifárias e consumos fora deste sistema não são controlados pelo Worker.

Opções mensais para discussão, sem autorização de gasto. R$ 10 para diagnóstico pontual, R$ 30 para pesquisa seletiva, R$ 50 para comparar produtos e R$ 100 para ensaio de rotina com revisão semanal. Divida o teto em reais pela cotação conservadora, descontando impostos e margem de segurança. A estimativa de infraestrutura incremental é US$ 0 dentro das franquias Free compartilhadas. Confira CPU, requisições, linhas lidas, escritas e espaço na conta antes de publicar ou ampliar frequência.

## Verificação e recuperação

Execute npm run build, npm test com STUDY, e os testes HTTP descritos no README apenas em D1 descartável. A suíte revoga todas as sessões locais. Testes de contrato usam respostas controladas, inclusive cota, modelo, falha, busca sem evidência, memória seletiva e reconciliação. Não fazem chamadas pagas. Teste a interface em larguras de 390 e 1440 pixels. Confira o bloqueio sem sessão, a pausa, o ciclo de pesquisa e a criação de memória.

Antes de migrar, interrompa o motor, desligue a agenda e a IA, registre a versão do Worker e o ponto de recuperação D1. Guarde uma exportação criptografada fora do Git e teste a importação em outro banco. D1 Time Travel fornece recuperação por até sete dias no Free. Para rollback de código, restaure a versão anterior do Worker, os bindings e o Cron anterior. As tabelas novas podem permanecer inativas. Não restaure dados por rotina. Em caso de corrupção, valide a cópia, o instante e o impacto sobre gravações posteriores antes de autorizar a restauração. Reconcilie o razão e bloqueie reenvios de tarefas já faturadas. Rotacione ADMIN_HASH com senha aleatória de alta entropia em cofre privado e revogue sessões em Consumo. O verificador SHA-256 não é indicado para senhas humanas. Recomenda-se Access com MFA antes de ampliar a equipe.

## Referências operacionais

[Responses](https://developers.openai.com/api/reference/resources/responses/methods/create) · [Pesquisa](https://developers.openai.com/api/docs/guides/tools-web-search/) · [Preços](https://developers.openai.com/api/docs/pricing) · [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) · [Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

[Agents](https://developers.cloudflare.com/agents/) · [Durable Objects](https://developers.cloudflare.com/durable-objects/) · [Workflows](https://developers.cloudflare.com/workflows/) · [Queues](https://developers.cloudflare.com/queues/) · [Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/) · [D1](https://developers.cloudflare.com/d1/) · [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) · [Workers AI](https://developers.cloudflare.com/workers-ai/configuration/bindings/) · [MCP](https://modelcontextprotocol.io/specification/)

## Revisão comercial 006A

Consulte [validação offline](VALIDATION.md) para a migração 0004, recuperação, atribuição ao titular e análises locais. Nenhum agente toma decisões comerciais.
