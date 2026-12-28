# Estúdio de marca • 007A.1

28/12/2026 · Protótipo de desenho e conteúdo. Depende do PR #5 na revisão `514fb6d0dfc5a59d16f1a96a89c898fc2846397b`. Não há marca ou nicho escolhido. Nenhum nome teve exclusividade jurídica ou domínio verificado. Os desenhos são interpretações demonstrativas originais, sem fotos, escala, especificações ou oferta.

## Como avaliar

No painel autenticado, abra **Estúdio de marca**, disponível também sem o estudo privado. O endereço interno inicial é `#estudio/A/comparar`. Compare conceito, sistema visual e textos. Clique em A, B ou C para ver a página inicial ou trocar de direção mantendo a ficha. Navegue pelas categorias, procure por nome ou SKU, abra as vistas e use Voltar. Em VINC·O, os botões numerados mudam a ilustração e a ficha de destino. A barra inferior identifica a demonstração durante a rolagem.

Para avaliação visual avulsa use o HTML gerado abaixo. Abra o arquivo baixado em um navegador com JavaScript. Não precisa de servidor, login, estudo privado, certificado, API ou extensão. A prévia não tem capacidade de consultar o painel, ler histórico ou registrar decisões. A política local bloqueia conexões e formulários. Nenhuma tela é enviada a uma loja.

## Direções

| Conceito | Posição e público | Sistema visual | Critério para avaliar |
| --- | --- | --- | --- |
| A · Véora | Curadoria de cenas cotidianas para quem aprecia desenho e narrativa. Voz contemplativa. | Símbolo de folhas dobradas, Bodoni Moda normal e itálica, marfim, argila e oliva. Cena vetorial de luz lateral em tela cheia, navegação sobreposta e margens largas. | A narrativa permite variar as categorias. Verifique se a atmosfera deixa espaço para entender cada objeto. |
| B · VINC·O | Índice para quem gosta de comparar por função. Voz direta. | V de três cortes, Space Grotesk, números monoespaçados, tinta azul e papel claro. Grade modular, desenhos sem escala e índice interativo. | Explicita lacunas. A precisão visual pode sugerir uma engenharia ainda não comprovada. |
| C · Pompilu | Objetos do cotidiano para quem prefere cor e humor. Voz acolhedora. | Flor expressiva, Baloo 2, ameixa, amarelo, rosa e verde. Adesivos, máscaras pontilhadas e recortes de contorno grosso. | Atribui personalidade aos objetos. Pode não agradar a quem prefere sobriedade. |

Veja os códigos de cor em **Sistema visual**. Os componentes compartilham o contrato de foco, rótulos, links e estados, com tratamentos próprios para marca, composição inicial, ilustrações, categorias, botões, cartões e ficha. Tipos de apoio usam fontes do sistema. Quatro arquivos Latin WOFF2 locais sem modificação seguem a SIL OFL 1.1 em [FONT-LICENSES.md](FONT-LICENSES.md). Ícones utilitários Lucide React, React, React DOM e Scheduler usam as licenças das versões fixadas no lockfile, incluídas também no HTML. Marcas e desenhos SVG em `src/studio/Art.tsx`. Sem serviço de imagem, fonte remota ou rastreador. O módulo só é solicitado no painel ao abrir o estúdio.

## Limites de dados e decisão

- `src/studio/model.ts` define quatro rascunhos DEMO com SKU próprio e publicação sempre falsa. Organização, acessórios, cuidados e conjuntos são hipóteses de navegação. O kit reúne duas referências sem pressupor economia ou frete conjunto. Nenhum preço, nota, estoque, prazo, material ou atributo de eficácia é exibido como confirmado.
- O atalho em **Registro do rascunho** mostra uma seleção documental local da 006A com origem, ID, variante, categoria, data e confiança. As referências não demonstram equivalência de produto. Faltam especificações, variantes, cuidados, condições, políticas, privacidade e análises fiscal e logística. Ajuda não coleta nem transmite contato. A busca é transitória. Só a categoria aparece no endereço.
- A versão é fixa no código. Para mudar arte ou texto após revisão, incremente `revision` em novo PR, mantenha os registros anteriores e atualize as expectativas de teste. O histórico traz os 100 últimos eventos do conceito mais o último de cada área da versão vigente. O Git preserva a composição de cada versão. O campo de revisão do rascunho comercial permanece pendente mesmo se o design for aprovado.
- `GET /api/design?concept=A` requer sessão e retorna autorização e histórico. Para POST, o Worker exige mesma origem, JSON, administrador e a identidade do titular da 006A verificada no servidor. A identidade é registrada pelo pseudônimo Titular 01. Sem vínculo válido a revisão é somente leitura. Nenhum certificado ou segredo novo. A simulação de identidade reside apenas no invólucro de teste.
- São nove áreas por conceito. Decisão, motivo e comentário vêm de listas fechadas. Solicitar alteração admite nova revisão. Aprovar ou rejeitar encerra a área nessa versão. Repetição idêntica por UUID é idempotente. Sequência divergente, pausa ou área encerrada bloqueiam a escrita. O lote D1 grava só o evento de design e a auditoria. Não existe ponte para aprovar produto, modificar catálogo, sincronizar, cobrar, publicar, captar leads ou disparar automação. A leitura pode falhar e ser atualizada sem liberar a gravação.

## Reprodução isolada

Use checkout limpo com Node 24 e Python 3.11 ou posterior. Com cache completo pode adicionar `--offline` à instalação. Não inclua arquivos privados.

```sh
unset STUDY
npm ci --no-audit --no-fund
npm run check
node tools/preview.mjs /tmp/dropAI-007A.html
```

Para a verificação visual opcional, use Python com Playwright instalado e Chromium local. Exporte CHROMIUM com o caminho do executável se não usar o navegador padrão do Playwright. A variável PREVIEW_DIR habilita capturas.

```sh
python3 test/display.py
PREVIEW_DIR=/tmp/capturas-007A python3 test/studio.py /tmp/dropAI-007A.html
```

O primeiro roteiro confere a interface 006A. O segundo abre o arquivo e intercepta o build do painel em memória, com respostas sintéticas. Confere 390, 768, 1024 e 1440 px, menu, Escape, foco, Enter, voltar, busca sem resultado, categorias, galeria, fontes, ajuda, revisão, sessão ausente, erro de histórico e retorno ao painel. Capturas em 390 e 1440 px registram a janela visível. O cenário integrado usa respostas controladas. A autorização e a persistência são testadas separadamente com Worker local, Miniflare e D1 temporário. Os testes de contraste cobrem pares principais, sem certificação integral de acessibilidade.

O workflow para PR público roda instalação limpa e `npm run check`. Os roteiros de navegador são locais. A suíte de integração aplica 0001–0005, testa os contratos anteriores e confere conteúdo e integridade na restauração de 15 tabelas selecionadas em destino descartável. Não use D1 remoto.

## Reversão

Sem integração, basta manter o PR fora da base e descartar a prévia avulsa. Para revisão local anterior, abra a base do PR #5 em outra pasta. Se for necessária reversão futura do código, reverta o commit em PR separado, sem apagar a tabela aditiva design_reviews ou o histórico de activity. A versão anterior ignora a tabela. Não execute DROP ou restauração em ambiente remoto.
