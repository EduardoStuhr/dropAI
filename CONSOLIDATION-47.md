# dropAI · Plano de consolidação e reversão

29/12/2026 BRT · Para Dot e Eduardo · **NO-GO**. Somente leitura de metadados GitHub e verificação local. Nenhum push, PR remoto novo, merge, implantação, chamada de negócio ou modificação de conta. A restrição de rollout se aplica também a versões sem tráfego, uploads, caminhos alternativos e ativações parciais.

## O que existe no GitHub

Consulta dos PRs por número, execução por SHA e comparação de commits. Os onze estavam abertos e indicavam integração possível com suas bases individuais e execução verde. Isso não comprova ausência de conflito entre todos nem valida uma futura árvore integrada.

| PR | Base | Head abreviado | CI confirmada |
|---|---|---|---|
| [#36](https://github.com/EduardoStuhr/dropAI/pull/36) | `main` | `80c2c1536` | [52644143655](https://github.com/EduardoStuhr/dropAI/actions/runs/52644143655) |
| [#37](https://github.com/EduardoStuhr/dropAI/pull/37) | `main` | `c0d39dee0` | [52644290568](https://github.com/EduardoStuhr/dropAI/actions/runs/52644290568) |
| [#38](https://github.com/EduardoStuhr/dropAI/pull/38) | `main` | `48f65d99b` | [52646201790](https://github.com/EduardoStuhr/dropAI/actions/runs/52646201790) |
| [#39](https://github.com/EduardoStuhr/dropAI/pull/39) | `fix/1-1-atlas-web-meter` | `b1b2a5d4d` | [52646879369](https://github.com/EduardoStuhr/dropAI/actions/runs/52646879369) |
| [#40](https://github.com/EduardoStuhr/dropAI/pull/40) | `main` | `3ef391cbf` | [52648076124](https://github.com/EduardoStuhr/dropAI/actions/runs/52648076124) |
| [#41](https://github.com/EduardoStuhr/dropAI/pull/41) | `main` | `6d55c8fe1` | [52650574815](https://github.com/EduardoStuhr/dropAI/actions/runs/52650574815) |
| [#42](https://github.com/EduardoStuhr/dropAI/pull/42) | `main` | `734d7ee89` | [52652413735](https://github.com/EduardoStuhr/dropAI/actions/runs/52652413735) |
| [#43](https://github.com/EduardoStuhr/dropAI/pull/43) | `fix/atlas-field-security` | `afd79296b` | [52653206236](https://github.com/EduardoStuhr/dropAI/actions/runs/52653206236) |
| [#44](https://github.com/EduardoStuhr/dropAI/pull/44) | `feat/supplier-triage-monitor` | `36211a201` | [52658350763](https://github.com/EduardoStuhr/dropAI/actions/runs/52658350763) |
| [#45](https://github.com/EduardoStuhr/dropAI/pull/45) | `feat/qa-local-research-operating-plan` | `e2bd51900` | [52661256800](https://github.com/EduardoStuhr/dropAI/actions/runs/52661256800) |
| [#46](https://github.com/EduardoStuhr/dropAI/pull/46) | `feat/qa-service-incident-drafts` | `2bbd19617` | [52663713995](https://github.com/EduardoStuhr/dropAI/actions/runs/52663713995) |

## Como evitar duas integrações da mesma mudança

1. Congelar apenas a lista de referências para auditoria. [main → #46](https://github.com/EduardoStuhr/dropAI/compare/526aa2d9cf4c6c12cb99625c64d944b2ed4c0f0b...2bbd196174625d01dc6049086f615a1afa19f755) estava 13 commits à frente, zero atrás, 75 arquivos e nenhum arquivo de migração no delta. Base local desta entrega `2bbd196174625d01dc6049086f615a1afa19f755`, árvore `337d9d47064a0cd787125e9e8bfb63e1ef1ca4e0`. Após autorização, conferir novamente todos os SHAs e as regras de branch. Parar se divergirem.
2. Usar como candidata única a ponta revisada do #46 com o patch 47. A cadeia de ancestrais confirmada é #37 → #38 (+2) → #39 (+1) → #40 (+1) → #41 (+1) → #42 (+1) → #43 (+2) → #44 (+1) → #45 (+1) → #46 (+1). A base declarada de cada PR nem sempre é seu pai imediato. Não reaplicar commits ou fazer dez squash merges sucessivos.
3. Exceção [#36 versus #38](https://github.com/EduardoStuhr/dropAI/compare/80c2c15368b6ffa13b7e22dadb693efa37577829...48f65d99bb35eb3c41c9eb6497af5c7c5332822e). Base comum `69e0d3e41a56f2a890a2ebf81f7a0b48868a8e67`, nove commits exclusivos de #36 e cinco do outro lado. Todos os 15 caminhos de #36 aparecem em #38. Oito blobs coincidem. Revisar os sete diferentes em `RESEARCH-STEP1.md`, `src/agents/{Control.tsx,research.ts,responses.ts,runtime.ts}`, `src/engine.ts` e `test/research-step1.test.ts`. Comparar as duas pontas diretamente com git diff de dois argumentos. A comparação de três pontos cobre apenas o lado novo. Exigir demonstração dos temas, citações, autorização BRT, reservas, análise local e deduplicação na ponta. O #36 não foi comprovado integralmente equivalente. Não mesclá-lo por ordem numérica.
4. Só após autorização própria, submeter a árvore consolidada para revisão contra a main vigente sem fechamento automático dos demais PRs. Conferir patch IDs, comparação de árvores e git merge-tree em checkout descartável. Se main avançar ou houver conflito, revisar manualmente medidor, concorrência, workflow e política REAL ONLY. Exigir nova CI no SHA resultante e nova decisão humana. A opção por um PR de consolidação não autoriza merge nem aciona tráfego.

## Evidências mínimas antes de qualquer rollout autorizado

| Passo | Executor e prova | Interromper se |
|---|---|---|
| Integridade | Dot confere pai, árvore, lockfile, diff de permissões, workflow, cron, testes e 120 itens literais. Confirmar que triggers de hospedagem não publicam o branch. | Diferença indevida, gatilho ou cobrança não verificada. |
| Testes | Checkout limpo com Node 24 e runner público padrão elegível. `npm ci --no-audit --no-fund`, `WRANGLER_SEND_METRICS=false STUDY='' npm run check`. Exigir relatórios HTTP/D1, 10 perfis, ORION, Gubo, pesquisa interceptada, 33 tabelas e telas Chrome 390/1440. | Falha, teste privado tornado obrigatório, regressão ou egress. |
| Banco | Dot compara as migrações locais 0001–0016 e o schema da instalação autorizada, backup restrito, restauração descartável e integrity_check. Comparar contagens, histórico, ponteiros e hashes sem expor linhas. | Qualquer migração não prevista. Nenhuma nova é exigida do #43 ao patch 47. Não executar novamente SQL antigo. |
| Controle externo | Eduardo decide separadamente se permite QA. Dot confirma que o bloqueio do ambiente foi resolvido pelo canal autorizado. Capturar versão ativa, checksum e ponto de retorno sem ler valores de segredos. | Recusa ou ausência de autorização. Não contornar. O estado comunicado por Dot é QA #43 `a9f3b722`, #44 sem tráfego. Não foi reverificado aqui. |
| Isolamento | Dot valida nome e host QA, D1 distinto, Access e Admin, orçamento normal, fila pausada, agenda e gates externos OFF, sem preview ou cron, bindings por nome e tipo e zero incremento no ledger. | Escopo, versão, banco ou saldo divergente. |
| Pacote e QA | Se expressamente liberado, vincular Worker e assets da mesma árvore. MIME por arquivo multipart de HTML `text/html`, JS `application/javascript` e CSS `text/css`. Conferir login positivo/negativo, CSRF, bloqueio de busca, relatórios, agenda, viewport e 120 itens. Somente verificações locais ou leitura administrativa autorizada. | Download em vez de render, perda de histórico, ativação de ação, chamada faturável ou divergência de MIME. |

**Rollback futuro.** Em incidente, interromper rollout, manter gates fechados e preservar reservas, contadores e trilha. Mediante autorização, restabelecer Worker e assets da versão efetivamente ativa anterior. Se for o #43, seu motor não contém a proteção 47, por isso manter qualquer execução paga bloqueada até conciliação. Não direcionar a uma versão sem tráfego por inferência. Não restaurar banco por rotina, não apagar ledger, não mudar credenciais. Revalidar sessão, acesso, índices, status, contadores e ausência de escrita. Merge, QA, produção, pesquisa de mercado e lançamento exigem decisões independentes.
