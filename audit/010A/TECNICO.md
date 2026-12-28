# Auditoria técnica consolidada · 010A

28/12/2026 · EduardoStuhr/dropAI · [Decisão executiva](EXECUTIVO.md) · [Matriz de decisão](matriz.csv)

## 1. O que foi verificado

Base auditada [#8](https://github.com/EduardoStuhr/dropAI/pull/8), SHA `652fe76bd5cb656292b91ce78f3e692b61431997`. A branch desta auditoria é `feat/phase-10a-final-readiness-audit` e parte desse SHA sobre `feat/phase-09a-business-simulator`. Este diretório contém somente os dois pareceres, a matriz e uma conferência local. Nenhuma mudança em runtime, dependências, banco, permissões, workflow ou configuração.

A [comparação da main com o #8](https://github.com/EduardoStuhr/dropAI/compare/b0d1124ccea1383b70c7cbc1355eeb157221dbbb...652fe76bd5cb656292b91ce78f3e692b61431997) indicou seis commits à frente, zero atrás, 75 caminhos distintos, dos quais 59 adicionados e 16 modificados. Cada par base–head apresentou exatamente um commit à frente, zero atrás e ancestral comum igual à base. Isso estabelece o pai direto na cadeia. Os mesmos arquivos aparecem em vários deltas.

O GitHub público mantém os commits e as solicitações abertas. A cópia de laboratório serviu para executar os testes. Uma branch pode existir sem estar integrada a main. Uma integração pode existir sem estar implantada. Uma implantação não demonstra homologação. O histórico informado de QA e produção não fornece os SHAs em execução hoje. Os ambientes não foram acessados nesta missão.

### Resultados cumulativos

| PR | Unitários e contratos aprovados | Integração aprovada | Total aprovado nesta versão | Privado pulado | Falhas | Origem da prova |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| #3 | 39 | N/A | 39 | 1 | 0 | Reexecução local da suíte disponível |
| #4 | 50 | 10 | 60 | 1 | 0 | Log de CI |
| #5 | 62 | 11 | 73 | 1 | 0 | Log de CI |
| #6 | 66 | 12 | 78 | 1 | 0 | Log de CI |
| #7 | 74 | 13 | 87 | 1 | 0 | Log de CI |
| #8 | 81 | 18 | 99 | 1 | 0 | Log de CI e reexecução limpa local |

Cada linha substitui a anterior como retrato do conjunto. Não somar linhas. Os logs de #4–8 contêm o SHA da base e do head, Node 24.22.3, build, resumo das duas suítes, verificação privada pulada e restauração local. São execuções de pull request sobre checkout de integração do GitHub. A referência local é a árvore do head. Os SHAs intermediários #4–7 não foram reexecutados individualmente nesta rodada.

**Lacuna da CI documental.** O [workflow do #8](https://github.com/EduardoStuhr/dropAI/blob/652fe76bd5cb656292b91ce78f3e692b61431997/.github/workflows/check.yml) usa ubuntu-24.04 padrão, Node 24, leitura de conteúdo, sem persistência de credenciais e com guarda de repositório público. Sua lista de bases termina na 008A. A base 009A desta auditoria não está incluída. Não alterar a automação para fabricar uma execução. O resultado do #8 não é CI do PR documental.

## 2. Cadeia verificada no GitHub

### [#3](https://github.com/EduardoStuhr/dropAI/pull/3) · 004.1 • Homologação, idempotência e segurança das leituras Shopify

**OPEN · sem merge · 8 arquivos.** Parte da main integrada. Recuperação, cotas, bloqueio de rede e leitura inicial. Sem CI no SHA. O contrato de escopos foi substituído no #4.

- Branch `fix/004-1-homologacao-seguranca` em [`e3e6ccd426ede0b6af4e2fc59da78e2462920066`](https://github.com/EduardoStuhr/dropAI/commit/e3e6ccd426ede0b6af4e2fc59da78e2462920066).
- Base `main` e pai direto [`b0d1124ccea1383b70c7cbc1355eeb157221dbbb`](https://github.com/EduardoStuhr/dropAI/commit/b0d1124ccea1383b70c7cbc1355eeb157221dbbb). [Comparação exata](https://github.com/EduardoStuhr/dropAI/compare/b0d1124ccea1383b70c7cbc1355eeb157221dbbb...e3e6ccd426ede0b6af4e2fc59da78e2462920066).
- Nenhuma execução localizada para o SHA. Build e 39 aprovações locais, 1 pulado, 0 falhas. Não atribuir CI ao #3.
- Documentos alterados — [OPERATIONS.md](https://github.com/EduardoStuhr/dropAI/blob/e3e6ccd426ede0b6af4e2fc59da78e2462920066/OPERATIONS.md).

<details><summary>Arquivos do delta #3</summary>

- `OPERATIONS.md`
- `src/engine.ts`
- `src/shopify.ts`
- `src/worker.ts`
- `test/engine.test.ts`
- `test/http.mjs`
- `test/shopify.test.ts`
- `tools/restore_check.py`

</details>

### [#4](https://github.com/EduardoStuhr/dropAI/pull/4) · 005A • Leitura comercial da Shopify, procedência e testes isolados

**OPEN · sem merge · 23 arquivos.** Depende do #3. Leitura paginada, escopos, evidência, CI e D1 com transporte de teste. Autorização, versão e custo de consultas reais pendentes.

- Branch `feat/phase-05a-commercial-integrations` em [`ed9ebf299392688a3a19f7633856504d8151dd76`](https://github.com/EduardoStuhr/dropAI/commit/ed9ebf299392688a3a19f7633856504d8151dd76).
- Base `fix/004-1-homologacao-seguranca` e pai direto [`e3e6ccd426ede0b6af4e2fc59da78e2462920066`](https://github.com/EduardoStuhr/dropAI/commit/e3e6ccd426ede0b6af4e2fc59da78e2462920066). [Comparação exata](https://github.com/EduardoStuhr/dropAI/compare/e3e6ccd426ede0b6af4e2fc59da78e2462920066...ed9ebf299392688a3a19f7633856504d8151dd76).
- [CI 52219912116](https://github.com/EduardoStuhr/dropAI/actions/runs/52219912116) · [job 161483159693](https://github.com/EduardoStuhr/dropAI/actions/runs/52219912116/job/161483159693) com sucesso. 50 + 10 aprovados, 1 pulado, 0 falhas.
- Documentos alterados — [COMMERCIAL.md](https://github.com/EduardoStuhr/dropAI/blob/ed9ebf299392688a3a19f7633856504d8151dd76/COMMERCIAL.md), [ENGINE.md](https://github.com/EduardoStuhr/dropAI/blob/ed9ebf299392688a3a19f7633856504d8151dd76/ENGINE.md), [OPERATIONS.md](https://github.com/EduardoStuhr/dropAI/blob/ed9ebf299392688a3a19f7633856504d8151dd76/OPERATIONS.md), [README.md](https://github.com/EduardoStuhr/dropAI/blob/ed9ebf299392688a3a19f7633856504d8151dd76/README.md).

<details><summary>Arquivos do delta #4</summary>

- `.github/workflows/check.yml`
- `COMMERCIAL.md`
- `ENGINE.md`
- `OPERATIONS.md`
- `README.md`
- `migrations/0003.sql`
- `package-lock.json`
- `package.json`
- `src/Hub.tsx`
- `src/engine.ts`
- `src/evidence.ts`
- `src/main.tsx`
- `src/shop-store.ts`
- `src/shopify.ts`
- `src/team.ts`
- `src/worker.ts`
- `test/core.test.ts`
- `test/evidence.test.ts`
- `test/fixtures.ts`
- `test/http.mjs`
- `test/integration.mjs`
- `test/shopify.test.ts`
- `tools/restore_check.py`

</details>

### [#5](https://github.com/EduardoStuhr/dropAI/pull/5) · 006A • Evidências comerciais, simulação financeira e revisão offline

**OPEN · sem merge · 19 arquivos.** Depende do #4. Dossiês, viabilidade e revisão com identidade simulada. Preços de varejo e hipóteses não fecham um custo entregue.

- Branch `feat/phase-06a-commercial-validation` em [`514fb6d0dfc5a59d16f1a96a89c898fc2846397b`](https://github.com/EduardoStuhr/dropAI/commit/514fb6d0dfc5a59d16f1a96a89c898fc2846397b).
- Base `feat/phase-05a-commercial-integrations` e pai direto [`ed9ebf299392688a3a19f7633856504d8151dd76`](https://github.com/EduardoStuhr/dropAI/commit/ed9ebf299392688a3a19f7633856504d8151dd76). [Comparação exata](https://github.com/EduardoStuhr/dropAI/compare/ed9ebf299392688a3a19f7633856504d8151dd76...514fb6d0dfc5a59d16f1a96a89c898fc2846397b).
- [CI 52243696901](https://github.com/EduardoStuhr/dropAI/actions/runs/52243696901) · [job 161558786180](https://github.com/EduardoStuhr/dropAI/actions/runs/52243696901/job/161558786180) com sucesso. 62 + 11 aprovados, 1 pulado, 0 falhas.
- Documentos alterados — [ENGINE.md](https://github.com/EduardoStuhr/dropAI/blob/514fb6d0dfc5a59d16f1a96a89c898fc2846397b/ENGINE.md), [OPERATIONS.md](https://github.com/EduardoStuhr/dropAI/blob/514fb6d0dfc5a59d16f1a96a89c898fc2846397b/OPERATIONS.md), [README.md](https://github.com/EduardoStuhr/dropAI/blob/514fb6d0dfc5a59d16f1a96a89c898fc2846397b/README.md), [VALIDATION.md](https://github.com/EduardoStuhr/dropAI/blob/514fb6d0dfc5a59d16f1a96a89c898fc2846397b/VALIDATION.md).

<details><summary>Arquivos do delta #5</summary>

- `.github/workflows/check.yml`
- `ENGINE.md`
- `OPERATIONS.md`
- `README.md`
- `VALIDATION.md`
- `migrations/0004.sql`
- `src/Commercial.tsx`
- `src/Hub.tsx`
- `src/assessment.ts`
- `src/commercial.css`
- `src/economics.ts`
- `src/main.tsx`
- `src/research.ts`
- `src/reviews.ts`
- `src/worker.ts`
- `test/display.py`
- `test/integration.mjs`
- `test/validation.test.ts`
- `tools/restore_check.py`

</details>

### [#6](https://github.com/EduardoStuhr/dropAI/pull/6) · 007A • Estúdio de marca, três protótipos navegáveis e revisão de design

**OPEN · sem merge · 20 arquivos.** Depende do #5. Estúdio, rascunhos, ilustrações originais e aprovação de design. Faltam marca escolhida, direitos e validação de produto.

- Branch `feat/phase-07a-brand-store-prototype` em [`326d5f067a0da5df83dbb8cbb7a5839382985330`](https://github.com/EduardoStuhr/dropAI/commit/326d5f067a0da5df83dbb8cbb7a5839382985330).
- Base `feat/phase-06a-commercial-validation` e pai direto [`514fb6d0dfc5a59d16f1a96a89c898fc2846397b`](https://github.com/EduardoStuhr/dropAI/commit/514fb6d0dfc5a59d16f1a96a89c898fc2846397b). [Comparação exata](https://github.com/EduardoStuhr/dropAI/compare/514fb6d0dfc5a59d16f1a96a89c898fc2846397b...326d5f067a0da5df83dbb8cbb7a5839382985330).
- [CI 52251342352](https://github.com/EduardoStuhr/dropAI/actions/runs/52251342352) · [job 161583092729](https://github.com/EduardoStuhr/dropAI/actions/runs/52251342352/job/161583092729) com sucesso. 66 + 12 aprovados, 1 pulado, 0 falhas.
- Documentos alterados — [FONT-LICENSES.md](https://github.com/EduardoStuhr/dropAI/blob/326d5f067a0da5df83dbb8cbb7a5839382985330/FONT-LICENSES.md), [README.md](https://github.com/EduardoStuhr/dropAI/blob/326d5f067a0da5df83dbb8cbb7a5839382985330/README.md), [STUDIO.md](https://github.com/EduardoStuhr/dropAI/blob/326d5f067a0da5df83dbb8cbb7a5839382985330/STUDIO.md).

<details><summary>Arquivos do delta #6</summary>

- `.github/workflows/check.yml`
- `.gitignore`
- `FONT-LICENSES.md`
- `README.md`
- `STUDIO.md`
- `migrations/0005.sql`
- `src/main.tsx`
- `src/studio/Art.tsx`
- `src/studio/Studio.tsx`
- `src/studio/decide.ts`
- `src/studio/fonts.ts`
- `src/studio/model.ts`
- `src/studio/studio.css`
- `src/style.css`
- `src/worker.ts`
- `test/integration.mjs`
- `test/studio.py`
- `test/studio.test.ts`
- `tools/preview.mjs`
- `tools/restore_check.py`

</details>

### [#7](https://github.com/EduardoStuhr/dropAI/pull/7) · 008A • Estúdio de marketing offline, calendário, peças e revisão editorial

**OPEN · sem merge · 23 arquivos.** Depende do #6. Calendário, criativos, métricas sintéticas, revisão editorial. Revisar licenças, alegações e finalidade antes de veiculação.

- Branch `feat/phase-08a-marketing-studio` em [`426aacdf5e905cdb689a4c3dd4a670664855829e`](https://github.com/EduardoStuhr/dropAI/commit/426aacdf5e905cdb689a4c3dd4a670664855829e).
- Base `feat/phase-07a-brand-store-prototype` e pai direto [`326d5f067a0da5df83dbb8cbb7a5839382985330`](https://github.com/EduardoStuhr/dropAI/commit/326d5f067a0da5df83dbb8cbb7a5839382985330). [Comparação exata](https://github.com/EduardoStuhr/dropAI/compare/326d5f067a0da5df83dbb8cbb7a5839382985330...426aacdf5e905cdb689a4c3dd4a670664855829e).
- [CI 52257290638](https://github.com/EduardoStuhr/dropAI/actions/runs/52257290638) · [job 161602367309](https://github.com/EduardoStuhr/dropAI/actions/runs/52257290638/job/161602367309) com sucesso. 74 + 13 aprovados, 1 pulado, 0 falhas.
- Documentos alterados — [MARKETING.md](https://github.com/EduardoStuhr/dropAI/blob/426aacdf5e905cdb689a4c3dd4a670664855829e/MARKETING.md), [README.md](https://github.com/EduardoStuhr/dropAI/blob/426aacdf5e905cdb689a4c3dd4a670664855829e/README.md).

<details><summary>Arquivos do delta #7</summary>

- `.github/workflows/check.yml`
- `.gitignore`
- `MARKETING.md`
- `README.md`
- `migrations/0006.sql`
- `src/main.tsx`
- `src/marketing/Creative.tsx`
- `src/marketing/Marketing.tsx`
- `src/marketing/Simulator.tsx`
- `src/marketing/api.ts`
- `src/marketing/audit.ts`
- `src/marketing/finance.ts`
- `src/marketing/jobs.ts`
- `src/marketing/marketing.css`
- `src/marketing/plan.ts`
- `src/studio/Studio.tsx`
- `src/studio/typefaces.ts`
- `src/worker.ts`
- `test/integration.mjs`
- `test/marketing.py`
- `test/marketing.test.ts`
- `tools/preview.mjs`
- `tools/restore_check.py`

</details>

### [#8](https://github.com/EduardoStuhr/dropAI/pull/8) · 009A • Central de simulação empresarial e razão de eventos isolados

**OPEN · sem merge · 21 arquivos.** Depende do #7. Laboratório de eventos, razão, recuperação e convivência dos dez perfis. Amostra fechada e avanço manual. Quatro roteiros com pendências.

- Branch `feat/phase-09a-business-simulator` em [`652fe76bd5cb656292b91ce78f3e692b61431997`](https://github.com/EduardoStuhr/dropAI/commit/652fe76bd5cb656292b91ce78f3e692b61431997).
- Base `feat/phase-08a-marketing-studio` e pai direto [`426aacdf5e905cdb689a4c3dd4a670664855829e`](https://github.com/EduardoStuhr/dropAI/commit/426aacdf5e905cdb689a4c3dd4a670664855829e). [Comparação exata](https://github.com/EduardoStuhr/dropAI/compare/426aacdf5e905cdb689a4c3dd4a670664855829e...652fe76bd5cb656292b91ce78f3e692b61431997).
- [CI 52263750379](https://github.com/EduardoStuhr/dropAI/actions/runs/52263750379) · [job 161623698644](https://github.com/EduardoStuhr/dropAI/actions/runs/52263750379/job/161623698644) com sucesso. 81 + 18 aprovados, 1 pulado, 0 falhas.
- Documentos alterados — [README.md](https://github.com/EduardoStuhr/dropAI/blob/652fe76bd5cb656292b91ce78f3e692b61431997/README.md), [SIMULATION.md](https://github.com/EduardoStuhr/dropAI/blob/652fe76bd5cb656292b91ce78f3e692b61431997/SIMULATION.md).

<details><summary>Arquivos do delta #8</summary>

- `.github/workflows/check.yml`
- `.gitignore`
- `README.md`
- `SIMULATION.md`
- `migrations/0007.sql`
- `src/main.tsx`
- `src/sim/Simulation.tsx`
- `src/sim/Views.tsx`
- `src/sim/api.ts`
- `src/sim/engine.ts`
- `src/sim/fixtures.ts`
- `src/sim/ledger.ts`
- `src/sim/simulation.css`
- `src/worker.ts`
- `test/integration.mjs`
- `test/sim-http.mjs`
- `test/simulation.py`
- `test/simulator.test.ts`
- `tools/preview.mjs`
- `tools/restore_check.py`
- `tools/sim-report.mjs`

</details>

## 3. Reprodução e resultados retidos

### Procedência da cópia

O acesso Git HTTPS direto do laboratório não validou a cadeia TLS. A verificação de certificado permaneceu ativa. A reprodução usou diretórios novos sem dependências, artefatos de build, bancos, arquivos privados ou credenciais, materializados das cópias de trabalho existentes. Antes de adicionar o diretório da auditoria, foram comparados os identificadores de blob do índice Git local com o GitHub por caminho e SHA imutável. Houve correspondência em 29 de 29 arquivos da cópia #3 e 86 de 86 da cópia #8. Não foi um clone direto com histórico. A CI do GitHub fez o checkout remoto do PR. Para comparar uma cópia local use `git rev-parse HEAD^{tree}` em cada commit de origem.

| Versão | Árvore local conferida com git write-tree | Reprodução limpa |
| --- | --- | --- |
| #3 | `73930c7c3c8a6b7574de8f476413632bc902ab77` | npm ci, build incluindo TypeScript e npm test |
| #8 | `3e3a8ba7dac9b37b5ff3c9d63094426540c72d9c` | npm ci, npm run check e duas gerações dos relatórios |

### Comandos seguros

Para reproduzir a auditoria a partir da raiz de uma cópia limpa do PR documental, sem arquivos pessoais ou variáveis de serviço, use Node 24 e Python 3 com SQLite. A instalação usa o registro de dependências. O restante do ensaio usa transporte interceptado e dados locais. Não use os comandos de implantação ou aponte os testes para um serviço remoto.

```sh
set -eu
export STUDY='' WRANGLER_SEND_METRICS=false
tmp="$(mktemp -d)"
npm ci --no-audit --no-fund
npm run check
node --experimental-strip-types tools/sim-report.mjs "$tmp/um"
node --experimental-strip-types tools/sim-report.mjs "$tmp/dois"
diff -qr "$tmp/um" "$tmp/dois"
sha256sum "$tmp/um/DEMO-resumo.csv"
node --experimental-strip-types audit/010A/verificar.mjs "$tmp/um"
```

O script final existe somente no PR da auditoria. A suíte `check` encadeia `npm run typecheck`, `npm run build` (tsc --noEmit e Vite), `npm test` e `npm run test:integration`. Para o #3, em outra cópia do seu próprio SHA execute apenas `npm ci --no-audit --no-fund`, `npm run build` e `npm test`. Não execute o antigo teste HTTP manual que requer configuração privada. A verificação privada pulada nos dois casos é a reconciliação das projeções do estudo, não fornecido ao ensaio.

- Laboratório de 28/12, Node 24.24.0 e Python 3.12.16. No #8, 71 pacotes instalados, build bem-sucedido, 82 testes unitários/contratuais registrados com 81 aprovados e um pulado. Os 18 de integração passaram. Saída 0.
- Dois lotes independentes de 35 JSON e um CSV foram idênticos byte a byte. SHA-256 de DEMO-resumo.csv — `2098ed48f767d0be06898cbac05a5b887cf32b3a1014e2846a86f6d1b07c5dd2`.
- [Conferência local](verificar.mjs) recalcula os três dossiês na data de corte, valida o calendário, compara cada JSON com a execução do roteiro, verifica totais fixados, pendências, formato da matriz e somas de orçamento. A comparação usa o mesmo motor. A prova independente dos saldos vem dos vetores e da segunda fórmula de [simulator.test.ts](../../test/simulator.test.ts).
- Os ensaios são adicionais à contagem da CI. Não houve teste de carga, varredura externa, autenticação em loja, consulta de fatura ou validação de dados reais.

### Navegador

Playwright Python 1.62.0, Chromium 158.0.8127.0. O executável de sistema estava incompleto. Foi usado Chromium do pacote público @sparticuz/chromium 158.0.1 em diretório temporário fora do projeto. Nenhuma dependência foi acrescentada ao aplicativo. Com Playwright e Chromium disponíveis, execute no mesmo shell após o build. Se necessário, defina CHROMIUM com o caminho do executável local.

```sh
export PREVIEW_DIR="$tmp/capturas"
node tools/preview.mjs "$tmp/marca.html"
node tools/preview.mjs "$tmp/marketing.html" --marketing
node tools/preview.mjs "$tmp/operacao.html" --sim
python test/display.py
python test/studio.py "$tmp/marca.html"
python test/marketing.py "$tmp/marketing.html"
python test/simulation.py "$tmp/operacao.html"
```

| Script | Execução observada | Limite |
| --- | --- | --- |
| display.py | 390 e 1440 px com banco vazio e dados sintéticos, 4 verificações | Sem teste de tablet nesse script |
| studio.py | A, B e C em 390, 768, 1024 e 1440 px e fluxo integrado com mock, 13 verificações | Arte e conteúdo de demonstração |
| marketing.py | Quatro larguras e fluxo integrado com mock, 5 verificações | Sem distribuição ou telemetria |
| simulation.py | Quatro larguras e fluxo integrado com mock, 5 verificações | Pausa, retomada, nova execução, histórico, filtros, download e rejeição. Corrida na interface é sequencial |

Os quatro scripts saíram com código 0. Foram encontrados 140 PNG temporários no diretório de capturas. Não se contam como 140 testes ou como revisão visual manual de cada tela. Os testes usam emulação em Chromium e não comprovam comportamento em aparelhos físicos, Safari ou leitores de tela.

## 4. Arquitetura, controles e riscos

**Superfície avaliada.** React e TypeScript empacotados por Vite. Um Worker serve os ativos e a API na mesma origem. D1 guarda documentos, sessões, tarefas, históricos, retratos do catálogo e o laboratório. O agendamento está declarado no código. Não há evidência aqui de uma instância Pages independente, de uma fila paga ou de um processo de IA em operação. Ver [entrada](../../src/main.tsx), [Worker](../../src/worker.ts), [acesso a dados](../../src/db.ts) e [operações](../../OPERATIONS.md).

**Dependências.** O [lockfile](../../package-lock.json) fixa React e React DOM 19.3.1, lucide-react 1.96.0, TypeScript 7.1.2, Vite 8.4.6, esbuild 0.28.2, Miniflare 5.20261217.1 e Wrangler 4.177.0. As 173 entradas além da raiz, incluindo opcionais por plataforma, têm integridade e resolução no registro npm. Há metadados de instalação em esbuild, fsevents e workerd. O npm emitiu aviso de scripts de instalação. Avaliar esses scripts e as Actions referenciadas por tags v4, inclusive fixação por SHA, antes de integração. Não houve envio do inventário a serviços de análise nem verificação atualizada de vulnerabilidades. Instalação reprodutível não atesta ausência delas.

| Controle | Observação | Risco e ação antes de uso real |
| --- | --- | --- |
| Sessões | Cookie __Host-dropai, Secure, HttpOnly, Strict, caminho raiz, oito horas. Registro com hash do identificador e dos verificadores de acesso. Logout remove sessão. Login limita 12 tentativas por IP em janela de dez minutos | Senha por papel com SHA-256 direto. Não há prova de MFA ou atribuição individual de todo ato. Adotar identidade individual forte e política adequada de armazenamento de senha. Validar expiração, rotação e revogação |
| Origem e autorização | POST exige origem idêntica e JSON, salvo webhook validado separadamente. Leitura e Admin têm caminhos distintos. Sessão inválida recebe 401, acesso insuficiente recebe 403 nos casos testados | Revisar quais dados de histórico o perfil de leitura deve enxergar. O limite declarado por Content-Length não demonstra limite efetivo para todos os corpos |
| Titular | [owner](../../src/reviews.ts) exige Admin e certificado apresentado, verificado, não revogado e com impressão SHA-256 correspondente ao identificador configurado. Produtos, marca, marketing e duas decisões DEMO têm controles próprios | Teste por mock. A decisão administrativa legada e a aprovação na fila não exigem esse mesmo certificado. Não tratá-las como autorização nominativa para gastar ou vender |
| Segredos | Revisão restrita à lógica de consumo e nomes no código. Nenhum valor consultado. Estado dos bindings remotos N/D | Considerar credenciais expostas comprometidas. Revogar, substituir por canal seguro e validar privilégio mínimo, separação de ambientes e encerramento de acessos antigos. Registrar apenas data, responsável e estado. Reavaliar visibilidade pública antes de inserir material sensível |
| Logs | activity, transições, memória e razões separados. Últimos 100 registros de atividade na consulta do painel. Erros de integração traduzidos para mensagens controladas | Filtros de texto têm alcance limitado. Metas, respostas e URLs podem reter informação sensível. Definir acesso, descarte e auditoria de exportações. Expiração lógica não comprova exclusão física |
| Pausa | Impede novas reivindicações e reservas. Testes verificam retomada, pausa em leitura de catálogo e bloqueio do UPDATE de simulação | Não cancela uma requisição já enviada. Agenda, tarefas manuais, credenciais e orçamento têm controles diferentes. Conferir pendências antes de retomar |

**Atenção ao acesso de rede.** O orçamento zero bloqueia o caminho pago de IA testado. O fluxo legado [processJob](../../src/worker.ts) ainda admite leitura de um feed HTTPS se configurado, com prazo de 8 s, sem redirecionamento. A leitura de Shopify tem outra autorização. Não usar orçamento zero como garantia universal de rede desligada. Conferir configuração e bloquear saídas não aprovadas em um futuro QA. Nenhum desses serviços foi acionado na auditoria.

### Dez perfis, agenda e memória

[Perfis e ferramentas locais](../../src/team.ts) · [Fila](../../src/engine.ts) · [Migração 0002](../../migrations/0002.sql) · [Contratos de dados](../../src/evidence.ts) · [Simulação](../../src/sim/engine.ts)

Horários abaixo são os valores iniciais da migração, UTC−03 fixo. Todos têm flag local inicial habilitada com teto individual zero. O controle inicial é nível 1, agenda desligada e pausa falsa. O estado efetivo em servidores é desconhecido. A coluna Web indica elegibilidade no código condicionada às demais permissões. Nenhum desses perfis pode comercializar.

| Perfil | Horário previsto | Tarefa observável em regras ou DEMO | Web elegível |
| --- | --- | --- | --- |
| NEXUS | 08h e 09h15 | Iniciar fluxo, reunir entregas e riscos, abrir pedido de revisão | Não |
| ATLAS | 06h | Contexto histórico, concorrência e evidência de mercado | Sim |
| MERCURY | 06h30 | Ranking e intervalos, reserva e saldo fictícios | Sim |
| TITAN | 07h | Referências de fornecimento, custo e rota simulados | Sim |
| APOLLO | 07h30 | Cenários, conferência de pagamentos, caixa e resultado | Não |
| ORION | 08h30 | Calendário e estratégia. No laboratório acompanha pedido e entrega | Sim |
| PIXEL | 08h30 | Direção visual e referência de ilustração local | Não |
| VISION | 08h30 | Roteiro, voz descrita, quadros e proposta de enquadramento | Não |
| IRIS | Sob demanda | Triagem e 37 respostas de teste fechadas sem envio no lote padrão | Não |
| SENTINEL | 09h | Sinais de evidência fraca, alegações e inconsistências de eventos | Não |

- O fluxo conversacional de sete etapas começa e termina em NEXUS, com ATLAS, MERCURY, TITAN, APOLLO e SENTINEL entre elas. A convivência dos dez foi conferida no pedido DEMO-OK. Não são dez modelos externos.
- A configuração versionada prevê um tick a cada cinco minutos. O Worker também reconhece o antigo disparo diário 15 10 UTC. Duas invocações artificiais foram exercitadas, sem prova de disparo remoto. Em modo agendado, a fila monta o dia uma vez e liga tarefas a horários anteriores. Os três perfis de 08h30 têm elegibilidade conjunta, mas a fila processa no máximo uma tarefa por vez. Desligar a agenda não cancela trabalho manual pendente.
- ID de solicitação e etapa, dependências, prazo de 24 h, trava de 90 s e atualização condicional evitam concorrência indevida. Falhas locais podem esperar 30 e 60 s, até três tentativas. Um tick posterior pode alongar a espera. Expiração com possível cobrança encerra o trabalho para conferência. O motor legado tem trava própria de 180 s e limite de 40 execuções por dia UTC.
- A memória do motor registra origem, confiança e vencimento. Resultados têm validade lógica de 30 dias, relatórios também alimentam a memória comum. O contexto de IA pode incluir quatro registros do perfil, dois comuns e até dez entregas anteriores truncadas. O estudo privado não foi reconciliado. O laboratório DEMO tem dependências no próprio snapshot e não enfileira tarefas no motor geral.

### OpenAI e limites

[Adaptador](../../src/provider.ts) · [Ensaios de controle](../../test/engine.test.ts) · [Notas do motor](../../ENGINE.md)

1. O nível 1 é local. O nível 2 pode permitir IA mediante habilitação, teto do ambiente, chave, operador, modelo e verbas. O nível 3 acrescenta revisão da tarefa de IA. O código não concede autorização comercial em nenhum nível.
2. A reserva condicional em microdólares considera teto de chamadas, dia, mês, perfil, tarefa, execução, modelo e busca. A tabela de configuração inicia zerada. A suíte confirma ausência de chamada com orçamento zero mesmo habilitando o provedor fictício. A ausência de valores reais consultados impede afirmar a configuração de uma conta.
3. Responses prevê store=false, limite de saída de 128 a 3.000 tokens, padrão 800, timeout de 45 s e no máximo uma busca elegível por tarefa. A busca só passa com chamada identificada e citação HTTPS. A rotina limita a dez referências, registra trecho e marca a origem como pendente. Isso não verifica a veracidade da página nem constitui política de retenção do provedor.
4. Uso informado é conferido com a reserva. Há tratamento para indisponibilidade, parâmetros, autorização, cota, modelo, excesso de chamadas, retorno incompleto e incerteza. Alguns erros previstos registram zero no contrato. Consumo incerto preserva reserva e impede repetição cega. Confrontar extrato real antes de liberar saldo.
5. Modelos e coeficientes no código são parâmetros locais. Compatibilidade, preço oficial vigente, câmbio, identidade, crédito, qualidade e custo efetivo permanecem N/D. Uma flag ou um nome de segredo não comprovam conexão. Não houve acesso à API ou cobrança.

### Shopify e fornecimento

[Contrato](../../COMMERCIAL.md) · [Cliente](../../src/shopify.ts) · [Persistência](../../src/shop-store.ts) · [Testes](../../test/shopify.test.ts)

- O cliente fixa Admin GraphQL 2026-10. Requer habilitação, domínio válido e token de servidor com validade superior a 60 s ou client credentials com grant por lote. Elegibilidade de organização e app precisa de comprovação. Se OAuth for apropriado, o contrato de token externo não implementa sozinho um fluxo completo de consentimento e renovação.
- Consulta escopos concedidos, exige read_products e read_inventory e usa read_locations para cobertura por local. Ausência de locais mantém a leitura permitida com lacuna explícita. Excesso, duplicidade de escopo ou mudança de política bloqueiam o retrato. Sem read_orders, mutações ou busca de pedidos. Webhooks de produto e nível de estoque validam tópico, domínio, assinatura e ID. Deduplicação por loja e evento. A recepção não demonstra assinatura ativa ou sincronização automática.
- Produtos, variantes, locais e níveis têm páginas de 50. Os testes percorreram 301 produtos e 301 variantes, além de 301 vínculos rastreados e dois locais. Última fotografia completa preservada por troca atômica de ponteiro após validação. Testados relação incompleta, duplicidade, checkpoint, retomada, trava expirada e pausa.
- Até 100 lotes diários na rota, limite interno de 2.000 páginas, trava de 60 s, execução com validade de 24 h e timeout de 10 s por requisição. O limite de 500 pontos do lote é reativo quando há metadados de custo. Não é garantia financeira. O teto diário pode interromper uma carga antes do limite de páginas. Medir volume elegível em QA. Respostas 401, 403, 429, THROTTLED e falhas de transporte foram simuladas.
- Sem login, consulta à loja ou teste de webhook real. Grant, versão efetivamente servida, formato de dados, concessão e rotação permanecem bloqueados. [Descritores de origem](../../src/evidence.ts) são registros documentais desativados. CJ é candidato, AliExpress é canal de vendedores, DSers é intermediário tecnológico e distribuidores nacionais continuam sem contraparte identificada. Sem cotação, estoque, fornecedor aprovado ou comunicação.

## 5. Evidência de mercado e ativos

A [revisão 006A.1](../../src/research.ts) registra consulta em 28/12/2026. As datas de publicação estão ausentes. Valores abaixo derivam dos campos em centavos e moeda, não de nova coleta na 010A. Os links documentam origem e podem mudar. K1, C1 e R1 correspondem à verificação Magalu informada pela coordenação. Os alvos e pontuações históricos são hipóteses de teste separadas do preço observado. Não foram usados para preencher custos ou demanda.

| ID | Fonte | Variante | Valor observado | Condição registrada | Confiança e ressalva |
| --- | --- | --- | ---: | --- | --- |
| K1 | [Magalu](https://www.magazineluiza.com.br/kit-organizador-de-mala-6-pecas-vivaxx-em-poliester-impermeavel-com-ziper-tamanhos-variados-para-viagem/p/kjdka222cc/md/asma/?seller_id=vivaxxoficial) | Vivaxx • 6 peças | BRL 22,50 | Pix • 1x R$ 25,00 | média, público. Poliéster com zíper. |
| K2 | [Magalu](https://www.magazineluiza.com.br/kit-6-pecas-organizadores-de-mala-p-viagem-bolsa-necessaire-jacki-design/p/cjj1c4bc94/md/ptpo/?seller_id=aclsecommerce) | Jacki Design • 6 peças | BRL 31,99 | 1x sem juros | média, público. Conjunto com nécessaires. |
| K3 | [Shopee](https://shopee.com.br/Kit-Organizador-de-Mala-6-Pe%C3%A7as-%E2%80%93-Praticidade-Organiza%C3%A7%C3%A3o-e-Economia-de-Espa%C3%A7o-cyc-900110-i.398626054.22399046709) | Cyc 900110 • 6 peças | BRL 20,00–22,00 | Faixa do anúncio • sem login | média, público. Variação não isolada. Cupom e entrega não computados. |
| K4 | [Mercado Livre](https://www.mercadolivre.com.br/kit-organizador-de-mala-bolsas-de-viagem-6-pecas-necessaires/up/MLBU4356779540) | Kit com zíper • 6 peças | BRL 33,85 | Índice público • promoção | baixa, público. Página direta indisponível. Avaliações da listagem. |
| C1 | [Magalu](https://m.magazineluiza.com.br/organizador-de-mala-viagem-necessaire-masculina-feminina-estojo-organizador-de-cabos-e-carregadoes-jp-bastianini/p/gh5cdfj6g8/ud/orgm/?seller_id=comprou-chegou) | Estojo de viagem • gh5cdfj6g8 | BRL 56,70 | Pix • 1x R$ 63,00 | média, público. Versão para cabos e carregadores. |
| C2 | [Shopee](https://shopee.com.br/Estojo-Organizador-Viagem-de-Cabos-e-Eletr%C3%B4nicos-i.408538143.14636225937) | Estojo de viagem • 14636225937 | BRL 78,90 | Página indexada há cerca de 4 semanas | média, público. Sem cupom ou frete computado. |
| C3 | [Mercado Livre](https://www.mercadolivre.com.br/bolsa-estojo-organizador-case-de-cabos-eletronicos-viagem/up/MLBU4683177943) | Compacto • dois compartimentos | BRL 19,00 | Índice público • promoção | baixa, público. Página direta indisponível. Couro sintético. Avaliações da listagem. |
| R1 | [Magalu](https://www.magazineluiza.com.br/rolo-tira-pelo-bolinha-lavavel-reutilizavel-com-adesivo-c32-jw-shop/p/acf78be1k5/ud/rotp/?seller_id=jwshop) | C32 lavável | BRL 24,99 | 1x sem juros | média, público. Modelo adesivo reutilizável. |
| R2 | [Mercado Livre](https://www.mercadolivre.com.br/rolo-reutilizavel-tira-pelos-cabelos-de-roupas-lavavel/up/MLBU3147716235) | Lavável • 10 × 17 cm | BRL 19,90 | Índice público de mês anterior | baixa, desatualizado. Página direta indisponível. Cor sortida. Avaliações da listagem. |
| C4 | [CJdropshipping](https://www.cjdropshipping.com/product/electronics-organizer-travel-cable-organizer-bag-waterproof-portable-digital-storage-bag-electronic-accessories-case-cable-charger-organizer-case-multifunctional-waterproof-storage-bag-p-1646726512265547776.html) | CJGJ1734054-Gray | USD 11,94 | Preço público em USD • 270 g | média, público. Frete não calculado. Sem cotação, conversão cambial ou comprovação de estoque. |

C4 é um preço público estrangeiro de possível fornecimento. Não há cotação vinculante, câmbio, disponibilidade ou frete para a rota pretendida. R2 está desatualizado. Os resultados indexados do Mercado Livre não autorizam inferir quantidade vendida. O estudo também registra lacunas de acesso a fontes de tendências e anúncios. Não preencher essas lacunas com zero.

A [avaliação local](../../src/assessment.ts) em 28/12 retornou para todos **Aguardando fornecedor**, elegibilidade falsa. O intervalo de varejo aceito pelo filtro foi R$ 20,00–33,85 para o kit, R$ 19,00–78,90 para o estojo e apenas R$ 24,99 para o rolo. Isso mistura versões e meios de pagamento. Não representa preço de mercado ajustado. Há 11 bloqueios em cada dossiê — premissas financeiras, demanda, margem, logística, diferenciação, fornecedor, devoluções, conformidade, automação, amostra e validação humana. O kit conjunto requer evidência da mesma rota e lote para mercadorias, fretes individuais e frete conjunto. A diferença permanece N/D.

**Marca e marketing.** [Estúdio](../../STUDIO.md), [licenças](../../FONT-LICENSES.md), [planejamento](../../src/marketing/plan.ts), [triagem](../../src/marketing/audit.ts) e [tarefas locais](../../src/marketing/jobs.ts). Véora explora narrativa editorial, VINC·O comparação funcional e Pompilu linguagem lúdica. As identidades são alternativas em demonstração. As ilustrações SVG não são fotos nem laudos. Há 30 dias por conceito, nove ideias, cinco formatos de arte (feed, carrossel, story, capa de reel e banner), cenas de 15/30/45/60 s e hipóteses para Instagram, TikTok, Facebook e Google. Os 90 itens têm dados sintéticos, sem prova e sem permissão de publicar. Sete perfis constroem saídas editoriais locais. A/B sem vencedor, sem produção de vídeo, rastreamento, campanha, loja transacional ou decisão final. As regras automáticas de alegações podem errar. Revisão de design não autoriza produto, e revisão de peça não autoriza veiculação.

## 6. Simulação e reconciliação

[Motor DEMO](../../src/sim/engine.ts) · [Trilha isolada](../../src/sim/api.ts) · [Razão](../../src/sim/ledger.ts) · [Concorrência HTTP](../../test/sim-http.mjs) · [Mapa completo dos 35 roteiros](../../SIMULATION.md)

- DEMO-009A.1, dois projetos e até 80 execuções por projeto, relógio lógico, uma variante e um fornecedor sintéticos, no máximo dois pedidos por execução. O avanço exige ação manual. Limites de 64 eventos, 16 controles e 32 recusas HTTP registradas por execução. Reiniciar aloca outra execução. A prévia usa memória e a rota autenticada usa D1 local.
- Vínculo entre projeto, execução, versão, sequência, origem e pacote fechado. Repetir o mesmo comando não lança novo efeito. Uma duplicata prevista no roteiro produz registro de auditoria sem nova cobrança. Conteúdo divergente ou ordem inválida não libera transição indevida. O controle de versão condiciona a alteração e o gatilho local espelha evento e linhas na mesma instrução.
- A concorrência HTTP por uma unidade teve um vencedor e um conflito. Após releitura, a falta de saldo aparece sem estoque negativo. Trânsito, devolução e recebimento não liberam a unidade para venda. A inspeção favorável repõe estoque. A baixa por dano apenas reclassifica o custo já debitado.
- Falha induzida no D1 temporário durante o lançamento do frete reverteu a alteração inteira, inclusive a aquisição anterior. A suíte recriou o Miniflare, conferiu o snapshot e uma tentativa pendente, retomou o despacho e verificou custo único. A fila DEMO testa espera de 2 e 4 horas lógicas e retenção após a terceira falha. Também foram exercitados interrupção de TITAN, expiração de reserva, acesso sem titular, emergência e respostas inválidas.
- O contador de fetch interceptado permanece estável na execução dos 35 roteiros. O teste do motor puro substitui fetch por falha. As tabelas anteriores selecionadas são comparadas antes e depois do fluxo. O modelo não insere tarefas no motor comercial. Não extrapolar isolamento do laboratório para todos os caminhos de um Worker configurado com integrações.
- No lote padrão, 318 eventos, 1.434 tarefas, 319 lançamentos, 37 tickets e uma entrada em fila de falhas. O desfecho de cada roteiro tem um vetor esperado de caixa, resultado, disponibilidade, perda, devolução financeira e despachos. Nos testes a fórmula por passo é separada da rotina de contabilização. Sem certificação contábil ou liquidação real.

| Caso com complete verdadeiro | Pendências | Intervenção que faltaria fora do laboratório |
| --- | ---: | --- |
| DEMO-AMOUNT | 1 | Valor corrigido e capturado. Verificar atendimento e despacho |
| DEMO-RACE | 2 | Dois saldos pagos sem entrega. Uma reserva, um pedido sem unidade. Resolver cada saldo separadamente |
| DEMO-DLQ | 1 | Falha terminal de contato. Conferir captura e decidir solução humana |
| DEMO-INCOMPLETE | 1 | Verificar a falta de uma unidade e a adequação da compensação parcial |

### Banco, preservação e reversão

| Migração aditiva | Objetos principais | Controle |
| --- | --- | --- |
| [0001](../../migrations/0001.sql) | records, activity, approvals, quota, events, sessions, locks | Estado inicial, sessão, deduplicação de evento e controle |
| [0002](../../migrations/0002.sql) | operators, tasks, transitions, memory, ledger, engine_config | Dez perfis, fila, gatilhos de trilha, reservas e tetos iniciais zero |
| [0003](../../migrations/0003.sql) | shop_runs, shop_pages, shop_rows, shop_active | Checkpoint, estágio e apontador da versão completa |
| [0004](../../migrations/0004.sql) | product_decisions | Decisão e versão do dossiê |
| [0005](../../migrations/0005.sql) | design_reviews | Histórico por área e conceito |
| [0006](../../migrations/0006.sql) | marketing_reviews | Histórico da peça por versão |
| [0007](../../migrations/0007.sql) | demo_runs, demo_events, demo_lines, demo_rejections | Estado e trilha DEMO com gatilho de gravação atômica |

[Suíte de integração](../../test/integration.mjs) e [verificação da restauração](../../tools/restore_check.py). Banco descartável, origem SQLite somente leitura, backup e segunda cópia em destino temporário, verificações de integridade e de chaves estrangeiras. A igualdade linha a linha foi verificada em 20 das 24 tabelas de aplicação. sessions, quota, events e locks ficam fora dessa comparação específica. O contador study é um agregado sintético sobre records, não outra tabela nem acesso ao estudo privado.

Contagens restauradas neste ensaio local, incluindo casos adicionais de permissão e recuperação. Alguns volumes de trilha podem variar com o agendamento dos testes. A condição de sucesso é a igualdade origem–destino no mesmo ensaio.

| Conjunto | Linhas conferidas |
| --- | --- |
| Base | records 16, activity 65, approvals 1 |
| Motor | operators 10, tasks 33, transitions 75, memory 34, ledger 0, engine_config 1 |
| Catálogo fictício | shop_runs 12, shop_pages 34, shop_rows 1.534, shop_active 5 |
| Decisões de teste | product_decisions 2, design_reviews 3, marketing_reviews 3 |
| Simulador | demo_runs 42, demo_events 344, demo_lines 349, demo_rejections 40 |

**Reversão agora.** Manter o PR documental sem merge não altera runtime ou dados. Retirar o diretório da auditoria em revisão posterior seria suficiente para reverter os documentos. Não houve aplicação remota de migrações.

**Contingência futura, dependente de autorização.** Registrar SHA compatível, versão, bindings por nome, esquema e ponto consistente. Bloquear novas tarefas e aguardar ou conciliar chamadas em curso. Guardar backup restrito fora do Git. Ensaiar recuperação em destino segregado, definir RPO e RTO, validar integridade, referências, contagens, saldos, pedidos, decisões e tratamento de sessões, travas, cotas e eventos. Sob decisão separada, voltar ao código compatível, preservando a trilha aditiva. Não reaplicar efeitos externos por replay. Reconciliar e manter a pausa até liberação. Sem DROP, exclusão de histórico ou restauração sobre produção neste procedimento de auditoria.

## 7. Método financeiro e custo desconhecido

[Modelo 006A](../../src/economics.ts) · [Mídia 008A](../../src/marketing/finance.ts) · [Razão DEMO](../../src/sim/ledger.ts). Os três têm objetivos diferentes. A análise do candidato exige entradas comprovadas. As hipóteses de campanha e as regras contábeis de teste não preenchem essas entradas.

| Medida | Como verificar no planejamento |
| --- | --- |
| Receita efetiva R | Valor cobrado após descontos e frete faturado quando aplicável, menos devoluções financeiras esperadas. Ajustar a base ao contrato e evitar deduzir o mesmo estorno duas vezes |
| Custo entregue variável D | Compra por variante, frete, embalagem, processamento, custo de importação, tributos sobre venda, taxas de pagamento e plataforma, logística reversa esperada e perda incremental. Evitar duplicar reembolso, mercadoria já baixada ou frete incluso |
| Contribuição por pedido | R − D − CAC total. O CAC inclui mídia e outros custos de aquisição. Na 006A há hipótese de um novo cliente por pedido. Em coorte real exigir clientes identificados de forma lícita e conciliação de atribuição |
| CAC máximo | Limite unitário antes de fixos = R − D. Para N pedidos, limite sustentável = R − D − fixos/N − margem de segurança desejada. Se N não positivo ou dados ausentes, N/D. Limite negativo indica inviabilidade na hipótese |
| Resultado e equilíbrio | Contribuição × N − fixos, seguido dos tributos sobre resultado aplicáveis. Equilíbrio em unidades = teto de fixos/contribuição apenas se contribuição positiva. Não somar mídia novamente quando já incluída em CAC |
| Giro e recebimento | Na 006A, aproximação com saídas mensais vezes dias de defasagem divididos por 30. Na operação futura simular o calendário de débitos, repasses líquidos, retenções, estornos e recompras. O maior déficit acumulado é a necessidade antes da folga |
| Capacidade simultânea | Para pedidos iguais sem repasse no intervalo, G = giro livre após obrigações já assumidas. E = pico de saída líquida por pedido até o repasse, sem custos já reservados. Se E positivo e conhecido, capacidade = piso de max(0,G)/E. Testar separadamente se a reserva cobre o pico de reembolsos. Se faltar dado, N/D |

Na 006A as entradas monetárias são em centavos e as taxas em pontos-base. A 008A deduz mídia integral uma vez, inclusive com conversões zero. Já a 009A reconhece receita na captura por hipótese e separa captura de resultado. Em seus casos fechados, resultado acumulado = caixa mais ativo recuperado em inspeção. Perdas não repetem o custo original. A disputa usa somente o saldo ainda capturado. Valores reais de CAC, ROAS, imposto, giro, retorno, prazo de repasse e capacidade são N/D.

O [executivo](EXECUTIVO.md) testa cinco tetos em reais e 20/20/40/20 por cento para validação, estrutura, giro e reserva. É um exercício arbitrário de alocação. As entradas oficiais de custo para a conta não foram verificadas. Não houve contratação, API paga, anúncio ou provisão de infraestrutura. O incremento de caixa autorizado e executado nesta auditoria foi zero, usando recursos existentes. O custo total de propriedade continua indeterminado.

## 8. Brasil · questões para revisão profissional

Fontes oficiais públicas consultadas em **28/12/2026** para triagem documental, sem validação do enquadramento individual ou parecer jurídico. Levar contratos, rota, público, fluxo de dados e documentos fiscais ao contador e ao advogado antes de operar.

| Tema e fonte | Evidência que falta antes do aceite |
| --- | --- |
| [CDC, Lei 8.078/1990](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm), arts. 6, 18, 30, 31, 35 a 38 e 49 | Revisar informação, publicidade identificável, prova das alegações, cumprimento da oferta e responsabilidade por vícios. Documentar atendimento e quem responde por cada etapa. Não presumir transferência integral ao fornecedor |
| [Decreto 7.962/2013](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm), arts. 2 a 6 | Conferir identidade e contato do vendedor, preço total, disponibilidade, prazo, restrições, correção de erros, confirmação, suporte e meio eficaz para desistência. Ensaiar direito de arrependimento de sete dias nas contratações abrangidas pelo art. 49 do CDC, marco de contagem, devolução dos valores e comunicação ao meio de pagamento. Diferenciar vício, arrependimento e política voluntária |
| [LGPD, Lei 13.709/2018](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm), arts. 6, 7, 18, 33 e 46 a 49, e [guia ANPD](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/anonimizado___guia_orientat-_seg_da_inf_p_atpp.pdf) | Mapear finalidade, base legal, minimização, operadores, compartilhamentos internacionais, retenção e direitos. Validar aviso, segurança, incidentes e tecnologias de rastreio antes de qualquer ativação |
| [Receita Federal, remessas internacionais](https://www.gov.br/receitafederal/pt-br/assuntos/aduana-e-comercio-exterior/manuais/remessas-postal-e-expressa) e [Simples Nacional](https://www8.receita.fazenda.gov.br/SimplesNacional/) | Identificar vendedor e importador, origem, classificação, regime, obrigações aduaneiras e incidência por destino. Não extrapolar regra de compra pessoal para revenda. Não presumir elegibilidade ao Simples ou custo tributário zero |
| [Referência de documento fiscal no portal NF-e](https://www.nfe.fazenda.gov.br/portaL/exibirArquivo.aspx?AspxAutoDetectCookieSupport=1&conteudo=twppWb2SCpo%3D#page=2) | A página inicial do portal não respondeu à ferramenta. Referência localizada no índice oficial. Validar com contador e SEFAZ da UF o modelo, vigência, emissão na saída, cancelamento e devolução. Nenhuma regra individual confirmada |
| [Direitos autorais, Lei 9.610/1998](https://www.planalto.gov.br/ccivil_03/leis/l9610.htm), arts. 28 e 29, e [INPI, marcas](https://www.gov.br/inpi/pt-br/servicos/marcas) | Conferir licença comercial, autoria, imagem, música, fontes e permissões por mídia. Pesquisar anterioridade e classes. Disponibilidade de domínio e proteção de marca são questões separadas |

Referência técnica adicional de segurança consultada na mesma data — [OWASP, armazenamento de senhas](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). A revisão de código é preventiva e não comprova segurança integral.

## 9. Regra de decisão

A [matriz](matriz.csv) é UTF-8 com delimitador ponto e vírgula. Campos de responsável são funções propostas, sem delegação externa. Estados não são percentuais nem uma escala automática.

| Estado | Significado |
| --- | --- |
| Comprovado | Fato delimitado por referência verificável |
| Implementado não homologado | Código presente sem aceite externo |
| Testado local | Resultado reproduzido em ambiente isolado |
| Simulado | Cenário ou identidade artificial |
| Pendente | Falta evidência ou decisão |
| Bloqueado | Ação impedida por escopo, autorização ou pré-requisito |
| N/A | Fora do escopo desta verificação |

GO restrito à avaliação local de material sintético. **NO-GO para integração automática da pilha, mudança de ambiente, lançamento, gasto e operação comercial.** O mapa sequenciado e os custos a apurar estão no executivo. O histórico de aprovação de uma área não libera outra. Nenhuma correção de funcionalidade foi feita. Aguardar decisão expressa do titular.
