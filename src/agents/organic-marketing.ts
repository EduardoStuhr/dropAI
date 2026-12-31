// Fase 6 · Marketing orgânico da Store Utilities. Funções puras e locais.
// Só gera rascunhos, links e cálculos. Não acessa redes sociais, Shopify ou IA.
import {
  c7LaunchMaps,
  C7_NF_BPS,
  type C7Map,
} from "../operations/c7-catalog.ts";
import {
  defaultApolloFinanceConfig,
  saleTable,
  type ApolloFinanceConfig,
  type SaleRow,
} from "../apollo-finance.ts";
import {
  chainHash,
  decide,
  findPii,
  MIN_MARGIN_BPS,
  orionCampaign,
  pixelBrief,
  visionScript,
  type createApprovalQueue,
  type createAuditLog,
} from "./governance.ts";

export const STORE_ORIGIN = "https://ap0ph9-tw.myshopify.com";
export const organicChannels = {
  instagram: "organic_social",
  tiktok: "organic_social",
  facebook: "organic_social",
  pinterest: "organic_social",
  youtube: "organic_video",
  email: "email",
  whatsapp: "organic_message",
} as const;
export type OrganicChannel = keyof typeof organicChannels;
export const marketingBudget = Object.freeze({
  totalCents: 10000,
  reserveCents: 8000,
  returnsCents: 2000,
  adsCents: 0,
});

export type ProductKey = "caixas" | "linha" | "luminaria";
export type Angle = "apresentacao" | "detalhes" | "cuidados";
export const productKeys: readonly ProductKey[] = [
  "caixas",
  "linha",
  "luminaria",
];
export const angles: readonly Angle[] = [
  "apresentacao",
  "detalhes",
  "cuidados",
];

type Copy = {
  hook: string;
  body: string;
  scenes: [string, string, string, string];
};

const catalog: Record<
  ProductKey,
  {
    sku: string;
    handle: string;
    short: string;
    hashtags: string[];
    images: string[];
    copy: Record<Angle, Copy>;
  }
> = {
  caixas: {
    sku: "KIT-0924-3000",
    handle: "kit-4-caixas-organizadoras-dobraveis-para-guarda-roupa",
    short: "Kit 4 Caixas Organizadoras",
    hashtags: [
      "#StoreUtilities",
      "#OrganizaçãoDeCasa",
      "#CaixaOrganizadora",
      "#GuardaRoupaOrganizado",
      "#DicasDeOrganização",
    ],
    images: [
      "Quatro caixas montadas e vazias, vistas de frente, em fundo neutro (1:1).",
      "Imagem com as medidas de cada caixa: 33 × 30 × 10 cm.",
      "Uma gaveta com itens separados nas divisórias e detalhe do visor transparente (4:5).",
      "Caixa montada ao lado de uma caixa dobrada, sem alterar cor ou estrutura.",
    ],
    copy: {
      apresentacao: {
        hook: "Abriu a gaveta e não sabe onde está cada coisa?",
        body: "O Kit 4 Caixas Organizadoras traz quatro organizadores de tecido cinza, com divisórias para separar meias, roupas íntimas e acessórios. Fora de uso, dá para dobrar e guardar.",
        scenes: [
          'Abrir uma gaveta com itens misturados. Texto: "Cadê minhas meias?"',
          'Mostrar as quatro caixas cinza lado a lado. Texto: "Kit com 4 caixas"',
          "Separar meias e acessórios nas divisórias e apontar o visor transparente.",
          'Fechar a gaveta e abrir de novo. Texto: "Veja as medidas no link"',
        ],
      },
      detalhes: {
        hook: "Antes de comprar um organizador, meça sua gaveta.",
        body: "Cada caixa do kit mede 33 × 30 × 10 cm (C × L × A). O kit tem 4 caixas dobráveis, com divisórias em formato colmeia e visor transparente. Elas não têm tampa nem alças.",
        scenes: [
          'Colocar uma fita métrica dentro de uma gaveta. Texto: "Meça antes de comprar"',
          'Mostrar uma caixa com o texto: "33 × 30 × 10 cm"',
          "Encaixar as caixas em uma gaveta onde elas realmente caibam.",
          'Mostrar o produto final. Texto: "Confira as medidas nas especificações"',
        ],
      },
      cuidados: {
        hook: "Como cuidar das suas caixas organizadoras.",
        body: "As caixas são de tecido e devem receber somente limpeza a seco: não são laváveis. Também não coloque mais de 5 kg em cada caixa. Quando não estiver usando, dobre para ocupar menos espaço.",
        scenes: [
          'Retirar da caixa os itens guardados. Texto: "Cuidados com o organizador"',
          'Passar um pano seco na superfície. Texto: "Somente limpeza a seco"',
          'Dobrar a caixa vazia. Texto: "Dobre quando não estiver usando"',
          'Mostrar a caixa montada. Texto: "Salve para lembrar depois"',
        ],
      },
    },
  },
  linha: {
    sku: "LINHA-MULTIFILAMENTO-DYNEEMA",
    handle: "linha-pesca-multifilamento-dyneema-015mm-100-metros",
    short: "Linha de Pesca Multifilamento Dyneema",
    hashtags: [
      "#StoreUtilities",
      "#Pesca",
      "#PescaEsportiva",
      "#LinhaMultifilamento",
      "#DicasDePesca",
    ],
    images: [
      "Um carretel cinza inteiro, com rótulo legível, em fundo neutro (1:1).",
      "Imagem destacando os dados do anúncio: 0,15 mm, #1.5 e 100 m.",
      "Carretel ao lado de uma trena ou referências de tamanho reais (4:5).",
      "Detalhe da linha sem simular teste de carga ou pesca que não aconteceu.",
    ],
    copy: {
      apresentacao: {
        hook: "Já conferiu a linha antes da próxima pescaria?",
        body: "A linha multifilamento Dyneema SX001 tem 0,15 mm de diâmetro e vem em um carretel com 100 metros, na cor cinza. Uma opção para trocar a linha ou deixar um carretel de reserva.",
        scenes: [
          'Mostrar um molinete sobre a mesa. Texto: "Sua linha está pronta para a pescaria?"',
          'Aproximar a câmera do carretel. Texto: "Multifilamento · 0,15 mm"',
          'Mostrar o rótulo do carretel. Texto: "100 metros · cor cinza"',
          'Colocar o carretel junto ao equipamento. Texto: "Veja os detalhes no link"',
        ],
      },
      detalhes: {
        hook: "#1.5 não quer dizer 1,5 mm.",
        body: "Nesta linha, #1.5 é a numeração comercial. O diâmetro é de 0,15 mm. A resistência informada pelo fornecedor é de 11,25 kg, e cada unidade vem com 1 carretel de 100 metros.",
        scenes: [
          'Mostrar de perto o rótulo do carretel. Texto: "#1.5 = 1,5 mm? Não."',
          'Texto na tela sobre a imagem do carretel: "#1.5 é a numeração comercial"',
          'Texto: "Diâmetro: 0,15 mm · Comprimento: 100 m"',
          'Mostrar o carretel completo. Texto: "Confira a medida que você usa"',
        ],
      },
      cuidados: {
        hook: "Três coisas para conferir antes de trocar a linha.",
        body: "Confira o diâmetro que você costuma usar, a capacidade do molinete ou da carretilha e a quantidade de linha necessária. Este carretel tem 100 metros de multifilamento cinza de 0,15 mm.",
        scenes: [
          'Mostrar equipamento de pesca na mesa. Texto: "Confira antes de trocar a linha"',
          'Texto: "1. Diâmetro que você usa"',
          'Mostrar o molinete. Texto: "2. Capacidade do equipamento"',
          'Mostrar o carretel. Texto: "3. Quantidade de linha: este tem 100 m"',
        ],
      },
    },
  },
  luminaria: {
    sku: "LUM-2229-0787",
    handle: "luminaria-de-mesa-led-com-grampo-regulavel-360-para-leitura",
    short: "Luminária de Mesa LED com Grampo",
    hashtags: [
      "#StoreUtilities",
      "#LumináriaDeMesa",
      "#DicasDeLeitura",
      "#CantinhoDeEstudos",
      "#UtilidadesParaCasa",
    ],
    images: [
      "Luminária preta apagada e cabo USB, em fundo neutro (1:1).",
      "Luminária acesa presa em um livro, durante a leitura (4:5).",
      "Luminária de pé sobre a mesa, com a haste em outra posição.",
      "Detalhe do compartimento de pilhas com aviso: 3 pilhas AAA não inclusas.",
    ],
    copy: {
      apresentacao: {
        hook: "Leve a luz até a página que você está lendo.",
        body: "A luminária LED com grampo pode ser presa em livros, notebooks, cabeceiras, prateleiras ou mesas. A haste flexível ajuda a direcionar a luz, e a base também fica de pé em superfícies planas.",
        scenes: [
          'Mostrar um livro aberto em ambiente com pouca luz. Texto: "Hora de ler?"',
          'Prender a luminária no livro. Texto: "Presa com grampo"',
          "Tocar no botão e ajustar a haste flexível.",
          'Colocar a luminária de pé na mesa. Texto: "Também fica de pé"',
        ],
      },
      detalhes: {
        hook: "Duas formas de usar esta luminária.",
        body: "A luminária funciona com o cabo USB, que vem na caixa, ou com 3 pilhas AAA, que não estão inclusas. Ela não é recarregável.",
        scenes: [
          'Mostrar a luminária e o cabo USB. Texto: "Como funciona esta luminária?"',
          'Conectar o cabo USB e acender. Texto: "1. Cabo USB incluso"',
          'Mostrar o compartimento de pilhas. Texto: "2. 3 pilhas AAA, não inclusas"',
          'Mostrar a luminária acesa. Texto: "Não é recarregável"',
        ],
      },
      cuidados: {
        hook: "Uma luminária, vários lugares para usar.",
        body: "Prenda a luminária na cabeceira para ler, no notebook para estudar ou deixe em pé sobre a mesa. Ela tem 5 LEDs SMD e é acionada por um botão de toque na base.",
        scenes: [
          'Mostrar a luminária presa na cabeceira. Texto: "Na cabeceira"',
          'Mostrar presa no notebook. Texto: "No notebook"',
          'Mostrar em uma prateleira ou mesa. Texto: "Na prateleira ou na mesa"',
          'Tocar no botão para desligar. Texto: "Onde você usaria?"',
        ],
      },
    },
  },
};

const brl = (cents: number) =>
  (cents < 0 ? "-" : "") +
  "R$ " +
  (Math.abs(cents) / 100).toFixed(2).replace(".", ",");

function own<T extends object>(obj: T, key: unknown): key is keyof T {
  return typeof key === "string" && Object.hasOwn(obj, key);
}

function product(key: ProductKey) {
  if (!own(catalog, key))
    throw new Error("Produto fora do catálogo de lançamento.");
  const entry = catalog[key];
  const map = c7LaunchMaps.find((m) => m.sku === entry.sku && m.active);
  if (!map) throw new Error("Produto inativo.");
  return { entry, map: { ...map, nfBps: C7_NF_BPS } satisfies C7Map };
}

function slug(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error(field + " vazio.");
  if (findPii(value).length)
    throw new Error(field + " contém dado pessoal ou segredo.");
  const s = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!s || s.length > 80) throw new Error(field + " inválido.");
  if (findPii(s).length)
    throw new Error(field + " contém dado pessoal ou segredo.");
  return s;
}

export type UtmInput = {
  path?: string;
  channel: OrganicChannel;
  campaign: string;
  content: string;
};

export function buildUtm(input: UtmInput): string {
  if (!own(organicChannels, input.channel))
    throw new Error("Canal não orgânico ou desconhecido.");
  const path = input.path ?? "/";
  if (
    !/^\/(?:(?:products|pages|collections|blogs)\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?)?$/.test(
      path,
    )
  )
    throw new Error("Use somente um caminho público da loja, sem parâmetros.");
  const url = new URL(path, STORE_ORIGIN);
  url.searchParams.set("utm_source", input.channel);
  url.searchParams.set("utm_medium", organicChannels[input.channel]);
  url.searchParams.set("utm_campaign", slug(input.campaign, "utm_campaign"));
  url.searchParams.set("utm_content", slug(input.content, "utm_content"));
  return url.toString();
}

export function readUtm(link: string) {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.origin !== STORE_ORIGIN) return null;
  const p = url.searchParams;
  const source = p.get("utm_source");
  const medium = p.get("utm_medium");
  const campaign = p.get("utm_campaign");
  const content = p.get("utm_content");
  if (
    !own(organicChannels, source) ||
    medium !== organicChannels[source] ||
    !campaign ||
    !content
  )
    return null;
  for (const name of [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
  ])
    if (p.getAll(name).length !== 1) return null;
  try {
    if (
      slug(campaign, "utm_campaign") !== campaign ||
      slug(content, "utm_content") !== content
    )
      return null;
  } catch {
    return null;
  }
  return { source, medium, campaign, content };
}

export function generateOrganicDraft(input: {
  actor?: string;
  product: ProductKey;
  angle: Angle;
  channel: OrganicChannel;
  campaign?: string;
  day?: number;
  paused?: boolean;
}) {
  const actor = input.actor ?? "ORION";
  const decision = decide({
    actor,
    action: "rascunho_campanha",
    payload: input,
    paused: input.paused,
  });
  if (decision.outcome !== "permitido_local") throw new Error(decision.reason);
  const { entry, map } = product(input.product);
  if (!angles.includes(input.angle)) throw new Error("Ângulo desconhecido.");
  const day = input.day ?? 1;
  if (!Number.isInteger(day) || day < 1 || day > 30)
    throw new Error("O dia deve ser de 1 a 30.");
  const copy = entry.copy[input.angle];
  const link = buildUtm({
    path: "/products/" + entry.handle,
    channel: input.channel,
    campaign: input.campaign ?? "lancamento_organico",
    content:
      "d" +
      String(day).padStart(2, "0") +
      "_" +
      input.product +
      "_" +
      input.angle,
  });
  const times = ["0–3 s", "3–8 s", "8–13 s", "13–18 s"];
  const directLink =
    input.channel === "facebook" ||
    input.channel === "pinterest" ||
    input.channel === "email" ||
    input.channel === "whatsapp";
  const cta = directLink
    ? "Confira os detalhes: " + link
    : input.channel === "youtube"
      ? "Acesse a Store Utilities para ver os detalhes do produto."
      : "Confira os detalhes da Store Utilities no link da bio.";
  const text = [
    copy.hook,
    copy.body,
    entry.short +
      " por " +
      brl(map.salePriceCents) +
      ", mais frete. Envio em até 2 dias úteis após a confirmação do pagamento.",
    cta,
    entry.hashtags.join(" "),
  ].join("\n\n");
  const campaign = orionCampaign(map, text);
  const video = visionScript(map);
  const image = pixelBrief(map);
  const storyboard = copy.scenes.map((scene, i) => times[i] + " • " + scene);
  const all = [text, ...storyboard, ...entry.images].join("\n");
  if (findPii(all).length)
    throw new Error("Dado pessoal ou segredo no rascunho.");
  const id =
    "org-" +
    chainHash(
      JSON.stringify([
        input.product,
        input.angle,
        input.channel,
        day,
        link,
        all,
      ]),
    );
  return {
    ...campaign,
    id,
    product: input.product,
    angle: input.angle,
    day,
    platform: input.channel,
    status: "rascunho_para_aprovacao" as const,
    link,
    hashtags: [...entry.hashtags],
    imageBrief: { ...image, brief: [...entry.images] },
    videoScript: { ...video, storyboard },
    adsCents: 0 as const,
    executed: false as const,
  };
}

export type OrganicDraft = ReturnType<typeof generateOrganicDraft>;

// 13 publicações principais em 30 dias. Dia 1 = primeira segunda-feira com a loja aberta.
export function organicCalendar(options: { paused?: boolean } = {}) {
  const out: {
    day: number;
    product: ProductKey;
    angle: Angle;
    channels: OrganicChannel[];
    links: Partial<Record<OrganicChannel, string>>;
  }[] = [];
  for (let day = 1; day <= 30; day++) {
    if (![0, 2, 4].includes((day - 1) % 7)) continue;
    const i = out.length;
    const key = productKeys[i % productKeys.length];
    const angle = angles[Math.floor(i / productKeys.length) % angles.length];
    const channels: OrganicChannel[] =
      key === "linha"
        ? ["tiktok", "instagram", "youtube"]
        : i % 2 === 0
          ? ["instagram", "tiktok", "facebook"]
          : ["instagram", "tiktok", "youtube"];
    const links: Partial<Record<OrganicChannel, string>> = {};
    for (const channel of channels)
      links[channel] = generateOrganicDraft({
        product: key,
        angle,
        channel,
        day,
        paused: options.paused,
      }).link;
    out.push({ day, product: key, angle, channels, links });
  }
  return out;
}

export function requestPublication(
  draft: OrganicDraft,
  queue: ReturnType<typeof createApprovalQueue>,
  audit: ReturnType<typeof createAuditLog>,
  now: number,
  paused = false,
) {
  if (
    draft.actor !== "ORION" ||
    draft.channel !== "organico" ||
    draft.budgetCents !== 0 ||
    !readUtm(draft.link)
  )
    throw new Error("Rascunho fora das regras orgânicas.");
  const payload = {
    text: draft.text,
    link: draft.link,
    video: draft.videoScript.storyboard,
    images: draft.imageBrief.brief,
  };
  const fingerprint = chainHash(JSON.stringify(payload));
  const summary =
    "Publicar rascunho " +
    draft.id +
    " em " +
    draft.platform +
    "; conteúdo " +
    fingerprint +
    (draft.reviewFlags.length
      ? "; revisar: " + draft.reviewFlags.join(", ")
      : "");
  const req = {
    actor: "ORION",
    action: "publicar_conteudo",
    payload,
    paused,
  };
  const result = queue.request(req, summary, now);
  audit.append(
    now,
    "decision" in result && !result.queued ? result.decision : decide(req),
  );
  return { ...result, executed: false as const };
}

// ---------- Preço, cupons e aquisição ----------

function summary(row: SaleRow) {
  const retained = Math.ceil((row.revenueCents * MIN_MARGIN_BPS) / 10000);
  return {
    payment: row.payment,
    zone: row.zone,
    priceCents: row.salePriceCents,
    revenueCents: row.revenueCents,
    profitCents: row.profitCents,
    marginBps: Math.round((row.profitCents * 10000) / row.revenueCents),
    nfCents: row.nfCents,
    retainedCents: retained,
  };
}

export type Discount =
  { type: "percent"; bps: number } | { type: "fixed"; cents: number };

export function evaluateDiscount(
  key: ProductKey,
  discount: Discount,
  config: ApolloFinanceConfig = defaultApolloFinanceConfig,
) {
  const { map } = product(key);
  let discountCents: number;
  if (discount.type === "percent") {
    if (
      !Number.isSafeInteger(discount.bps) ||
      discount.bps < 0 ||
      discount.bps >= 10000
    )
      throw new Error("Percentual de desconto inválido.");
    discountCents = Math.round((map.salePriceCents * discount.bps) / 10000);
  } else if (discount.type === "fixed") {
    if (!Number.isSafeInteger(discount.cents) || discount.cents < 0)
      throw new Error("Desconto inválido.");
    discountCents = discount.cents;
  } else throw new Error("Tipo de desconto inválido.");
  const price = map.salePriceCents - discountCents;
  if (price <= 0)
    throw new Error("Desconto deve deixar o preço acima de zero.");
  const rows = saleTable([{ ...map, salePriceCents: price }], config).map(
    summary,
  );
  const acceptable = rows.every(
    (r) => r.profitCents > 0 && r.profitCents >= r.retainedCents,
  );
  return {
    product: key,
    originalCents: map.salePriceCents,
    discountCents,
    priceCents: price,
    rows,
    worstProfitCents: Math.min(...rows.map((r) => r.profitCents)),
    acceptable,
  };
}

export const launchCoupon = Object.freeze({
  code: "BEMVINDO5",
  discount: { type: "percent", bps: 500 } as const,
  products: ["caixas", "linha"] as readonly ProductKey[],
  validDays: 7,
  maxUses: 10,
  maxItemsPerOrder: 1,
  firstOrderOnly: true,
  combinable: false,
});

export function launchCouponProposal(
  discount: Discount = launchCoupon.discount,
  products: readonly ProductKey[] = launchCoupon.products,
) {
  const plans = (["advanced", "basic"] as const).map((shopifyPlan) => ({
    shopifyPlan,
    items: products.map((p) =>
      evaluateDiscount(p, discount, {
        ...defaultApolloFinanceConfig,
        shopifyPlan,
      }),
    ),
  }));
  return {
    ...launchCoupon,
    discount,
    products: [...products],
    excluded: productKeys.filter((p) => !products.includes(p)),
    plans,
    acceptable:
      products.length > 0 &&
      plans.every((p) => p.items.every((i) => i.acceptable)),
    status: "proposta_aguardando_titular" as const,
    createdInShopify: false as const,
  };
}

export function acquisitionCeiling(
  key: ProductKey,
  config: ApolloFinanceConfig = defaultApolloFinanceConfig,
) {
  const base = evaluateDiscount(key, { type: "fixed", cents: 0 }, config);
  const breakEvenCents = Math.max(0, base.worstProfitCents);
  const room = Math.min(
    ...base.rows.map((r) => r.profitCents - r.retainedCents),
  );
  // Arredonda para baixo em reais inteiros.
  const recommendedCents = Math.max(0, Math.floor(room / 100) * 100);
  return {
    product: key,
    actors: ["ORION", "APOLLO"] as const,
    breakEvenCents,
    recommendedCents,
    authorizedAdsCents: 0 as const,
    breakEvenRoas:
      breakEvenCents > 0
        ? Math.max(
            ...base.rows
              .filter((r) => r.profitCents === base.worstProfitCents)
              .map((r) => r.priceCents / breakEvenCents),
          )
        : null,
    rows: base.rows,
  };
}

// ---------- Métricas ----------

export type ChannelMetric = {
  channel: OrganicChannel;
  impressions: number;
  clicks: number;
  sessions: number;
  addToCart: number;
  orders: number;
  newCustomers: number;
  revenueCents: number;
  contributionCents: number;
  spendCents: number;
  refundedOrders: number;
};

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

export function marketingKpis(m: ChannelMetric) {
  if (!own(organicChannels, m.channel)) throw new Error("Canal desconhecido.");
  for (const [k, v] of Object.entries(m)) {
    if (k === "channel") continue;
    if (
      typeof v !== "number" ||
      !Number.isSafeInteger(v) ||
      (v < 0 && k !== "contributionCents")
    )
      throw new Error("Métrica inválida: " + k + ".");
  }
  if (m.refundedOrders > m.orders)
    throw new Error("Devoluções maiores que o número de pedidos.");
  if (m.newCustomers > m.orders)
    throw new Error("Clientes novos maiores que o número de pedidos.");
  return {
    channel: m.channel,
    ctr: ratio(m.clicks, m.impressions),
    conversion: ratio(m.orders, m.sessions),
    addToCartRate: ratio(m.addToCart, m.sessions),
    averageOrderCents: ratio(m.revenueCents, m.orders),
    cacCents: ratio(m.spendCents, m.newCustomers),
    refundRate: ratio(m.refundedOrders, m.orders),
    netContributionCents: m.contributionCents - m.spendCents,
    alerts:
      m.spendCents > marketingBudget.adsCents ? ["GASTO_NAO_AUTORIZADO"] : [],
  };
}

// ---------- Mensagens diretas ----------

export type MessageKind =
  | "boas_vindas"
  | "lancamento"
  | "carrinho"
  | "pedido_confirmado"
  | "pedido_enviado"
  | "pos_entrega";

export function customerMessageDraft(input: {
  kind: MessageKind;
  channel: "email" | "whatsapp";
  product?: ProductKey;
  consent?: boolean;
}) {
  if (input.channel !== "email" && input.channel !== "whatsapp")
    throw new Error("Canal de mensagem inválido.");
  const marketing = ["boas_vindas", "lancamento", "carrinho"].includes(
    input.kind,
  );
  if (marketing && input.consent !== true)
    throw new Error("Mensagem de marketing exige consentimento específico.");
  const decision = decide({
    actor: marketing ? "ORION" : "IRIS",
    action: marketing ? "rascunho_campanha" : "rascunho_resposta_cliente",
  });
  if (decision.outcome !== "permitido_local") throw new Error(decision.reason);
  const key = input.product ?? "caixas";
  const { entry, map } = product(key);
  const link = (content: string, path = "/products/" + entry.handle) =>
    buildUtm({
      path,
      channel: input.channel,
      campaign: marketing ? "relacionamento" : "pedido",
      content: content + "_" + key,
    });
  let subject: string;
  let body: string;
  switch (input.kind) {
    case "boas_vindas":
      subject = "Boas-vindas à Store Utilities";
      body =
        "Olá! Obrigado por se inscrever para receber novidades da Store Utilities. Reunimos utilidades para o seu dia a dia, com medidas e detalhes explicados em cada página. Conheça: " +
        link("boas_vindas", "/");
      break;
    case "lancamento":
      subject = "Conheça: " + entry.short;
      body =
        "Olá! " +
        entry.short +
        " está disponível na Store Utilities por " +
        brl(map.salePriceCents) +
        ", mais frete. Veja as especificações e o prazo da sua região: " +
        link("lancamento");
      break;
    case "carrinho":
      subject = "Ficou alguma dúvida sobre sua compra?";
      body =
        "Olá! Você deixou um item no carrinho da Store Utilities: " +
        entry.short +
        ". Se tiver dúvida sobre medidas, uso ou prazo de entrega, é só falar com o nosso atendimento. Para voltar ao produto: " +
        link("carrinho");
      break;
    case "pedido_confirmado":
      subject = "Recebemos o pagamento do pedido {pedido}";
      body =
        "Olá! O pagamento do pedido {pedido} foi confirmado. O envio acontece em até 2 dias úteis após essa confirmação. Quando for enviado e o código estiver disponível, você receberá as informações de rastreamento.";
      break;
    case "pedido_enviado":
      subject = "Seu pedido {pedido} foi enviado";
      body =
        "Olá! Seu pedido {pedido} foi enviado pela transportadora {transportadora}. Código de rastreamento: {rastreio}. Saiba como acompanhar: " +
        link("pedido_enviado", "/pages/como-acompanhar-seu-pedido");
      break;
    case "pos_entrega":
      subject = "Como foi receber seu pedido {pedido}?";
      body =
        "Olá! O pedido {pedido} consta como entregue. Se precisar de ajuda com o produto ou se algo chegou diferente do esperado, fale com o atendimento da Store Utilities informando o número do pedido: " +
        link("pos_entrega", "/pages/contact");
      break;
    default:
      throw new Error("Tipo de mensagem desconhecido.");
  }
  const footer = marketing
    ? input.channel === "email"
      ? "\n\nVocê recebeu este e-mail porque aceitou receber novidades. Para deixar de receber: {descadastro}."
      : "\n\nPara não receber mais novidades, responda SAIR."
    : "";
  return {
    actor: marketing ? ("ORION" as const) : ("IRIS" as const),
    kind: input.kind,
    channel: input.channel,
    purpose: marketing ? ("marketing" as const) : ("transacional" as const),
    subject: input.channel === "email" ? subject : null,
    text: body + footer + "\n\nEquipe Store Utilities",
    status: "rascunho_para_aprovacao" as const,
    needsOwnerApproval: true as const,
    sent: false as const,
  };
}
