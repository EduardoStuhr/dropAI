# dropAI

> **11.7 · Academia** · [Fichas dos dez perfis, exercícios offline e limites](ACADEMIA.md). Sem consumo de IA na prática.

> **11 · Mesa e tech** · [Pesquisa por SKU, vitrine privada, ensaio de conciliação e aceite](DESK.md). 0016 sobre 0015. NO-GO para vendas e produção.

> **10B · NO-GO** · [Relatório, diagnóstico CJ e reversão](READINESS.md). Painel privado em QA, sem lançamento. Sonda desligada por padrão. Sem nova migração.

> **08B e preparação 09B** · [Agenda privada e consentimento](EDITORIAL.md) · [Procedimentos, validação e reversão](PROCEDURES.md). Sobre 0013, mudanças aditivas 0014 e 0015. Nenhuma autorização de operação ou publicação.

> **06B e preparação 07B** · [Matriz comercial](ELIGIBILITY.md) e [estúdio privado, testes e reversão](PRIVATE-STUDIO.md). Sobre 0011, aplicar 0012 e 0013 somente em QA autorizado. Sem aprovação comercial ou publicação.

> **05B.12 · Fontes em QA.** [Guia, limites, testes e reversão](SOURCES.md). Requer 0011 sobre 0010. Novas leituras desligadas por padrão. Nenhuma ativação ou chamada autorizada por este documento.

> **05B.11 · Operação somente com fontes verificadas.** [Matriz, diagnóstico Shopify, testes e reversão](REAL-ONLY.md). A migração 0010 é necessária. Não importar estudos nem publicar prévias. As instruções de laboratório e ativação de fases anteriores são históricas. Este PR não autoriza deploy ou chamadas externas.

> **05B.5 · CJ somente QA** — [Preparação, confirmação e reversão](ACTIVATION.md#cj-05b5). Em Equipe → Conectividade, o titular prepara e confirma a autenticação. A variante C4 tem confirmação separada. O Worker exige a migração local 0009, os segredos independentes `CJ_API_KEY` e `CJ_VAULT_KEY` e rotação comprovada antes de habilitar as flags. Não cole valores no painel. Emissão, renovação e leitura começam bloqueadas. Não há logout, automação ou homologação real nesta entrega.

> **05B.1** • Consulte [ativação manual, conectividade e limites](ACTIVATION.md) antes de usar o motor. A nova autorização por etapa e os bloqueios de QA prevalecem sobre as orientações anteriores.

Central administrativa de pesquisa. React + TypeScript no navegador, Worker com Static Assets, D1 e Cron no mesmo domínio. A aplicação não contém dados de clientes, pesquisas privadas, endereços da instalação, identificadores de banco ou credenciais de implantação. **Não adicione esses dados em issues, PRs, exemplos ou fixtures.**

Consulte [o motor de agentes](ENGINE.md) para configurar limites, modos de execução, relatórios, diagnóstico e recuperação. A IA começa desligada.

## Validação comercial 006A

Veja [o procedimento offline da 006A](VALIDATION.md). Esta versão empilhada sobre o PR #4 inclui o radar público documentado, cálculo em centavos, seis análises locais e revisão humana restrita. A migração 0004 é aditiva. O painel comercial também abre em banco migrado sem o estudo privado. A verificação isolada abaixo continua válida com as quatro migrações.

## Verificação isolada 005A

Veja [integrações comerciais, limites e recuperação](COMMERCIAL.md). O código depende do PR #3. O teste padrão usa Node 24, npm, Python 3.11+ e um diretório temporário gravável. Em checkout limpo, sem `.dev.vars`, `STUDY`, credenciais ou arquivos privados, execute

```sh
npm ci --no-audit --no-fund
npm run check
```

A instalação usa o lockfile. Com o cache npm completo, acrescente `--offline` à instalação. O comando de verificação roda typecheck, build, testes de unidade e contrato, segurança, Worker local com Miniflare e recuperação do D1 descartável. Somente a reconciliação privada é opcional. A CI depende da disponibilidade do GitHub Actions para repositório público, sem deploy ou acesso aos ambientes. As instruções de importação e publicação abaixo não fazem parte dessa verificação.

## Desenvolvimento local

Requisitos: Node 24, Python 3.11+, npm. Execute na raiz. A criação de acesso se recusa a sobrescrever arquivos existentes. Use um diretório de trabalho privado.

```sh
npm ci
node tools/access.mjs
npm run build
npm run migrate
npm run dev -- --port 8788 --test-scheduled
```

Use a senha aleatória de private/access.txt no ambiente local. O script grava apenas o hash em .dev.vars. Em produção gere outra senha aleatória de 192 bits, use cofre privado e configure somente ADMIN_HASH como secret do Worker. Não use senha humana com esse verificador. Alterar o hash invalida as sessões existentes. VIEWER_HASH é opcional e deve ser distinto.

Somente para reconciliação offline isolada, o importador exige Shopify-Fase-02.json, .xlsx e .pdf na pasta de entrada. Confere linhas e valores contra o workbook, lê o texto por página e guarda os hashes dos arquivos. O JSON é a referência para fragmentos de URL em hyperlinks. A carga substitui blocos por chave, não é um carregador incremental para conjuntos com tamanhos diferentes. A SQL contém informações sensíveis. Não faça commit dela.

## Testes

- npm test verifica domínio, cenários e adaptadores. Defina STUDY com o caminho do JSON para incluir reconciliação privada.
- node test/http.mjs usa exclusivamente localhost na porta 8788 com D1 descartável, teste agendado e nível máximo 1. Exercita pausa, sessão, CSRF e Cron. Para os casos opcionais de perfil e deduplicação, injete LOCAL_READER e LOCAL_HOOK no processo de teste, o hash SHA-256 do primeiro em VIEWER_HASH, o segundo em SHOP_SECRET e o domínio de teste example.myshopify.com em SHOP_DOMAIN do Wrangler local. Nunca utilize dados de autenticação de produção.
- npm run build faz a checagem de tipos e a compilação.

## Publicação controlada

O ID D1 versionado é um marcador deliberado. Crie uma cópia privada da configuração na raiz, troque o ID pelo banco do ambiente e passe --config com essa cópia aos comandos remotos. Defina os secrets pelo painel ou wrangler secret put sem colocá-los no TOML. Confirme a conta e os limites antes de qualquer operação remota. Para um ambiente novo, aplique as migrações D1 antes da carga, execute o importador em máquina confiável e use d1 execute com --remote. Bancos inicializados pela SQL direta já possuem as tabelas, a migração é idempotente. Não use exportações públicas de D1.

O deploy aprovado usa wrangler deploy com a configuração privada e os assets compilados. Mantenha o nome de Worker e o banco existentes. Não publique uma segunda infraestrutura automaticamente. O Cron verifica a fila a cada cinco minutos. A geração da rotina diária começa desligada. Tarefas solicitadas manualmente continuam elegíveis mesmo com a agenda diária desligada. Use Interromper para bloquear o processamento global. Não existe pipeline de publicação por merge. Reverta o Worker pela versão anterior e recupere D1 separadamente se necessário.

Consulte [Operação, integrações e segurança](OPERATIONS.md).

## Estúdio de marca • 007A

[Comparação dos três conceitos, prévia local, limites da revisão e testes](STUDIO.md). Demonstração sem comércio ou publicação.

## Estúdio de marketing · 008A

[Prévia local, calendário, roteiros, simulações, revisão e testes](MARKETING.md). Rascunhos sem veiculação ou gasto.

### 009A · Central de simulação

Somente em laboratório, gere a prévia independente com `node tools/preview.mjs /tmp/dropAI-009A.html --sim` após instalar as dependências. A prévia só usa memória. Em [SIMULATION.md](SIMULATION.md) estão os 35 roteiros, as hipóteses do razão, os limites, a reprodução dos testes e a reversão. Todos os dados são fictícios.
