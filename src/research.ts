// Public documentary observations only. Extend by adding products and new revisions, never overwriting observations.
export const revision = "006A.1";
export const consulted = "2026-12-28";
export const products = [
  {
    id: "mala",
    name: "Kit organizador de mala",
    variant: "6 peças",
    risk: "Conferir medidas, composição das seis peças, zíperes e volume embalado.",
  },
  {
    id: "cabos",
    name: "Estojo organizador de cabos",
    variant: "Unidade de viagem",
    risk: "Verificar dimensões internas, divisórias e compatibilidade com acessórios.",
  },
  {
    id: "rolo",
    name: "Rolo reutilizável tira-pelos",
    variant: "Unidade lavável",
    risk: "Verificar desgaste, aderência após lavagem e compatibilidade com tecidos.",
  },
];
export type Category =
  | "público"
  | "cotação"
  | "estimativa"
  | "hipótese"
  | "histórico"
  | "desatualizado"
  | "não verificado"
  | "simulado";
export type Fact = {
  id: string;
  version: number;
  product: string;
  variant: string;
  kind:
    "varejo" | "fornecimento" | "preço-alvo" | "demanda" | "custo" | "atributo";
  source: string;
  url: string | null;
  consulted: string;
  published: string | null;
  value: number | null;
  upper: number | null;
  currency: "BRL" | "USD" | null;
  condition: string;
  category: Category;
  confidence: "baixa" | "média" | "alta";
  state: "observado" | "pendente" | "confirmado";
  note: string;
  author: string;
  basis?: "centavos" | "pb" | "dias" | "pontos" | "parecer";
  route?: string;
  lot?: string;
  rating: number | null;
  reviews: number | null;
  complaints: number | null;
};
function retail(
  id: string,
  product: string,
  variant: string,
  source: string,
  url: string,
  value: number,
  condition: string,
  note: string,
  rating: number | null = null,
  reviews: number | null = null,
  upper: number | null = null,
): Fact {
  return {
    id,
    version: 1,
    product,
    variant,
    kind: "varejo",
    source,
    url,
    consulted,
    published: null,
    value,
    upper,
    currency: "BRL",
    condition,
    category: "público",
    confidence: rating === null ? "média" : "baixa",
    state: "observado",
    note,
    author: "Pesquisa documental 006A",
    rating,
    reviews,
    complaints: null,
  };
}
const ml = "Mercado Livre",
  mag = "Magalu",
  sh = "Shopee";
export const observations: Fact[] = [
  retail(
    "K1",
    "mala",
    "Vivaxx • 6 peças",
    mag,
    "https://www.magazineluiza.com.br/kit-organizador-de-mala-6-pecas-vivaxx-em-poliester-impermeavel-com-ziper-tamanhos-variados-para-viagem/p/kjdka222cc/md/asma/?seller_id=vivaxxoficial",
    2250,
    "Pix • 1x R$ 25,00",
    "Poliéster com zíper.",
  ),
  retail(
    "K2",
    "mala",
    "Jacki Design • 6 peças",
    mag,
    "https://www.magazineluiza.com.br/kit-6-pecas-organizadores-de-mala-p-viagem-bolsa-necessaire-jacki-design/p/cjj1c4bc94/md/ptpo/?seller_id=aclsecommerce",
    3199,
    "1x sem juros",
    "Conjunto com nécessaires.",
  ),
  retail(
    "K3",
    "mala",
    "Cyc 900110 • 6 peças",
    sh,
    "https://shopee.com.br/Kit-Organizador-de-Mala-6-Pe%C3%A7as-%E2%80%93-Praticidade-Organiza%C3%A7%C3%A3o-e-Economia-de-Espa%C3%A7o-cyc-900110-i.398626054.22399046709",
    2000,
    "Faixa do anúncio • sem login",
    "Variação não isolada. Cupom e entrega não computados.",
    null,
    null,
    2200,
  ),
  retail(
    "K4",
    "mala",
    "Kit com zíper • 6 peças",
    ml,
    "https://www.mercadolivre.com.br/kit-organizador-de-mala-bolsas-de-viagem-6-pecas-necessaires/up/MLBU4356779540",
    3385,
    "Índice público • promoção",
    "Página direta indisponível. Avaliações da listagem.",
    4.9,
    148,
  ),
  retail(
    "C1",
    "cabos",
    "Estojo de viagem • gh5cdfj6g8",
    mag,
    "https://m.magazineluiza.com.br/organizador-de-mala-viagem-necessaire-masculina-feminina-estojo-organizador-de-cabos-e-carregadoes-jp-bastianini/p/gh5cdfj6g8/ud/orgm/?seller_id=comprou-chegou",
    5670,
    "Pix • 1x R$ 63,00",
    "Versão para cabos e carregadores.",
  ),
  retail(
    "C2",
    "cabos",
    "Estojo de viagem • 14636225937",
    sh,
    "https://shopee.com.br/Estojo-Organizador-Viagem-de-Cabos-e-Eletr%C3%B4nicos-i.408538143.14636225937",
    7890,
    "Página indexada há cerca de 4 semanas",
    "Sem cupom ou frete computado.",
  ),
  retail(
    "C3",
    "cabos",
    "Compacto • dois compartimentos",
    ml,
    "https://www.mercadolivre.com.br/bolsa-estojo-organizador-case-de-cabos-eletronicos-viagem/up/MLBU4683177943",
    1900,
    "Índice público • promoção",
    "Página direta indisponível. Couro sintético. Avaliações da listagem.",
    4.9,
    10,
  ),
  retail(
    "R1",
    "rolo",
    "C32 lavável",
    mag,
    "https://www.magazineluiza.com.br/rolo-tira-pelo-bolinha-lavavel-reutilizavel-com-adesivo-c32-jw-shop/p/acf78be1k5/ud/rotp/?seller_id=jwshop",
    2499,
    "1x sem juros",
    "Modelo adesivo reutilizável.",
  ),
  {
    ...retail(
      "R2",
      "rolo",
      "Lavável • 10 × 17 cm",
      ml,
      "https://www.mercadolivre.com.br/rolo-reutilizavel-tira-pelos-cabelos-de-roupas-lavavel/up/MLBU3147716235",
      1990,
      "Índice público de mês anterior",
      "Página direta indisponível. Cor sortida. Avaliações da listagem.",
      4.6,
      286,
    ),
    category: "desatualizado",
  },
  {
    ...retail(
      "C4",
      "cabos",
      "CJGJ1734054-Gray",
      "CJdropshipping",
      "https://www.cjdropshipping.com/product/electronics-organizer-travel-cable-organizer-bag-waterproof-portable-digital-storage-bag-electronic-accessories-case-cable-charger-organizer-case-multifunctional-waterproof-storage-bag-p-1646726512265547776.html",
      1194,
      "Preço público em USD • 270 g",
      "Frete não calculado. Sem cotação, conversão cambial ou comprovação de estoque.",
    ),
    kind: "fornecimento",
    currency: "USD",
  },
];
export const roadblocks = [
  [
    "Amazon Brasil",
    "https://www.amazon.com.br",
    "Acesso bloqueado. Sem oferta confirmada.",
  ],
  [
    "Google Trends",
    "https://trends.google.com/trends/explore?geo=BR",
    "Série de interesse indisponível.",
  ],
  [
    "TikTok Creative Center",
    "https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/pt",
    "Portal acessível, sem série verificável por variante.",
  ],
  [
    "Meta Ads Library",
    "https://www.facebook.com/ads/library/",
    "Consulta indisponível.",
  ],
  [
    "Shopee • rolo",
    "https://shopee.com.br/Rolo-Tira-Pelos-Lav%C3%A1vel-Reutiliz%C3%A1vel-para-Roupas-Sof%C3%A1-e-Estofados-UNIDADE-i.1497313697.58214998018",
    "Sem ficha verificável para a variante.",
  ],
];
export const checks = [
  [
    "CDC • arts. 18, 30, 31 e 49",
    "https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm",
    "Revisar responsabilidade na cadeia, vícios, oferta, informação e arrependimento em sete dias da assinatura ou recebimento nas hipóteses aplicáveis.",
  ],
  [
    "Comércio eletrônico • Decreto 7.962",
    "https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm",
    "Exibir identificação, preço total, condições, prazo, canais de atendimento e meios para arrependimento.",
  ],
  [
    "Procon-SP",
    "https://www.procon.sp.gov.br/wp-content/uploads/2024/08/Guia_de_Comercio_Eletronico.pdf#page=14",
    "Definir devolução sem ônus no arrependimento e fluxo de restituição.",
  ],
  [
    "LGPD",
    "https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm",
    "Mapear finalidade, base legal, minimização, direitos e transferências internacionais.",
  ],
  [
    "ANPD",
    "https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-sobre-seguranca-da-informacao-para-agentes-de-tratamento-de-pequeno-porte",
    "Revisar acesso, retenção, proteção e incidentes com parceiros.",
  ],
  [
    "Receita Federal",
    "https://www.gov.br/receitafederal/pt-br/assuntos/aduana-e-comercio-exterior/manuais/despacho-de-importacao/topicos-1/importacao-por-conta-e-ordem-e-importacao-por-encomenda-1/importacao-por-encomenda/o-que-e-a-importacao-por-encomenda",
    "Identificar o importador e a modalidade. Não assumir que a operação é importação por encomenda.",
  ],
  [
    "Simples Nacional",
    "https://www8.receita.fazenda.gov.br/SIMPLESNACIONAL/Arquivos/manual/perguntaosn.pdf#page=13",
    "Confirmar regime, atividade, emissão de nota, bases e tributos com contador. Não assumir elegibilidade.",
  ],
  [
    "Siscomex",
    "https://www.gov.br/pt-br/servicos/credenciar-pessoa-juridica-no-siscomex",
    "Revisar habilitação, classificação, restrições e tratamento aduaneiro da operação proposta.",
  ],
];
type Role =
  | "plataforma"
  | "marketplace"
  | "intermediário"
  | "fornecedor"
  | "fabricante"
  | "distribuidor";
export function sourcing(product: string) {
  const cj = observations.find(
    (x) => x.product === product && x.kind === "fornecimento",
  );
  function entry(
    name: string,
    role: Role,
    url: string | null,
    note: string,
    listing?: Fact,
  ) {
    return {
      name,
      role,
      url,
      consulted: url ? consulted : null,
      note,
      product,
      variant: listing?.variant ?? null,
      listing: listing ?? null,
      confidence: "Não verificado",
      approved: false,
      cost: null,
      currency: null,
      moq: null,
      warehouse: null,
      stock: null,
      freight: null,
      days: null,
      tracking: null,
      returns: null,
      custom: null,
      integration: null,
      api: null,
    };
  }
  return [
    entry(
      "CJdropshipping",
      "plataforma",
      cj?.url ??
        (product === "mala"
          ? "https://www.cjdropshipping.com/product/8-piece-set-luggage-divider-bag-travel-storage-clothes-underwear-shoes-organizer-packing-cube-bag-p-1386852733046362112.html"
          : product === "rolo"
            ? "https://cjdropshipping.com/product/lint-roller-hair-remover-ball-reusable-gel-lint-roller-for-pet-hair-upgrading-reusable-lint-rollers-washable-sticky-roller-ball-p-1525299716655951872.html"
            : "https://developers.cjdropshipping.com/en/api/start/Products-Synchronization-Processing.html"),
      cj
        ? "Somente listagem pública."
        : product === "mala"
          ? "Oito peças, excluído da comparação."
          : product === "rolo"
            ? "Modelo esférico, equivalência pendente."
            : "Sem variante equivalente.",
      cj,
    ),
    entry(
      "AliExpress",
      "marketplace",
      "https://www.aliexpress.com/",
      "Sem ficha verificável para esta variante.",
    ),
    entry(
      "DSers",
      "intermediário",
      "https://www.dsers.com/help/",
      "Ferramenta de integração. Sem fornecimento comprovado.",
    ),
    entry(
      "Martins Atacado",
      "distribuidor",
      product === "rolo"
        ? "https://www.martinsatacado.com.br/produto/rolo-tira-pelo-adesivo-lavavel-western-home-etilux_RL119"
        : null,
      product === "rolo"
        ? "Referência RL119. Preço, disponibilidade e operação de envio não confirmados."
        : "Sem oferta equivalente verificada.",
    ),
    entry(
      "Nacional a identificar",
      "fornecedor",
      null,
      "Sem proposta ou documentos.",
    ),
    entry(
      "Origem industrial a identificar",
      "fabricante",
      null,
      "Sem identificação comprovada.",
    ),
  ];
}
