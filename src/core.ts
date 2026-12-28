export type Row = Record<string, any>;
export type Data = Record<string, Row[]>;
export const agents = ["ATLAS", "MERCURY", "TITAN", "NEXUS"];
export function finance(p: Row, h: Row, q: number, ai = 0) {
  const price = p["Preço teste R$"] * h["Preço ×"],
    cost = p["Custo alvo R$"] * h["Produto ×"],
    freight = p["Frete R$"] * h["Frete ×"],
    tax = price * h["Tributos %"],
    gateway = price * h["Gateway %"],
    platform = price * h["Shopify %"],
    returns = price * h["Devolução %"],
    pack = h["Embalagem R$"],
    cac = h["CAC R$"],
    fixed = h["Fixos R$/mês"] + ai;
  if (
    !Number.isInteger(q) ||
    q < 1 ||
    !price ||
    [
      price,
      cost,
      freight,
      tax,
      gateway,
      platform,
      returns,
      pack,
      cac,
      fixed,
      ai,
      h["Dias de caixa"],
    ].some((v) => !Number.isFinite(v) || v < 0)
  )
    throw Error("Revise os valores");
  const mc =
    price - cost - freight - tax - gateway - platform - returns - pack - cac;
  const max = mc + cac - fixed / q;
  return {
    price,
    cost,
    freight,
    tax,
    gateway,
    platform,
    returns,
    pack,
    cac,
    fixed,
    mc,
    max,
    margin: mc / price,
    profit: q * mc - fixed,
    revenue: q * price,
    roas: cac ? price / cac : null,
    minimum: max > 0 ? price / max : null,
    breakEven: mc > 0 ? Math.ceil(fixed / mc) : null,
    cash:
      Math.ceil((q * h["Dias de caixa"]) / 30) *
      (cost + freight + cac + pack + tax + returns),
  };
}
export function analyze(
  agent: string,
  d: Data,
  feed: Row[] = [],
  prior: Row[] = [],
  market = "Brasil",
) {
  const counts = (rows: Row[], field: string) =>
    new Set(rows.map((r) => r[field])).size;
  if (!d.Produtos?.length) throw Error("Importe a pesquisa antes de executar");
  const risks = d.Projeções.filter(
    (r) => r.Cenário === "Base" && r.Pedidos === 50 && r["Líquido¹ R$"] < 0,
  );
  if (agent === "ATLAS") {
    const offers = d.Concorrentes.map((r) => r.Vitrine);
    const trends = feed
      .filter((f) => f.kind === "demand" && f.market === market)
      .map((f) => {
        const old = prior.find(
          (a) =>
            a.kind === f.kind &&
            a.id === f.id &&
            a.market === market &&
            a.date < f.date,
        );
        return {
          ID: f.id,
          volume: f.volume,
          variação: old?.volume ? f.volume / old.volume - 1 : null,
          saturação:
            old &&
            old.sellers > 0 &&
            f.sellers > old.sellers * 1.2 &&
            f.price < old.price * 0.9
              ? "Possível saturação"
              : old
                ? "Sem alerta"
                : "Histórico insuficiente",
        };
      });
    return {
      summary:
        offers.length +
        " vitrines de referência • " +
        trends.length +
        " sinais externos em " +
        market,
      sources: ["Concorrentes", "Mercados", "Nichos"],
      items: trends.length
        ? trends
        : d.Nichos.slice(0, 5).map((r) => ({
            Nicho: r.Nicho,
            nota: r["Nota /100"],
            concorrência: r["Saturação / competição"],
            série: "Sem atualização externa",
          })),
    };
  }
  if (agent === "MERCURY") {
    const items = d.Ranking.map((r) => {
      const offers = d.Ofertas.filter((o) => o.ID === r.ID).map(
        (o) => o["Preço exibido R$"],
      );
      const fresh = feed.filter(
        (f) => f.id === r.ID && f.kind === "demand" && f.market === market,
      );
      const points = Object.entries(r)
        .filter(([k]) => /\/(20|15|10)$/.test(k))
        .reduce((a, [, v]) => a + Number(v), 0);
      return {
        ID: r.ID,
        produto: r.Produto,
        nota: points,
        menorBR: offers.length ? Math.min(...offers) : null,
        maiorBR: offers.length ? Math.max(...offers) : null,
        preçoExterno: fresh[0]?.price ?? null,
        alerta: risks.some((a) => a.ID === r.ID)
          ? "Déficit no teste"
          : "Validar",
      };
    }).sort((a, b) => b.nota - a.nota);
    return {
      summary:
        items.length +
        " notas recalculadas • " +
        d.Ofertas.length +
        " preços comparados",
      sources: ["Ranking", "Ofertas", "Projeções"],
      items,
    };
  }
  if (agent === "TITAN") {
    const live = feed
      .filter((f) => f.kind === "stock" && f.market === market)
      .map((f) => ({
        ID: f.id,
        fornecedor: f.supplier,
        total: f.cost + f.freight,
        prazo: f.days,
        estoque: f.stock,
        risco: !f.stock
          ? "Ruptura"
          : Date.now() - Date.parse(f.date) > 7200000
            ? "Saldo vencido"
            : "Validar documentação",
      }));
    const items = d.Cotações.map((r) => ({
      ID: r.ID,
      origem: r["Empresa ou canal"],
      referência: r["R$ referência"],
      pendência: r.Incerteza,
    }));
    return {
      summary:
        counts(items, "ID") +
        " famílias com referências • " +
        live.length +
        " saldos externos",
      sources: ["Cotações", "Fornecedores"],
      items: [...live, ...items],
    };
  }
  if (agent !== "NEXUS") throw Error("Agente desconhecido");
  return {
    summary:
      risks.length +
      " resultados negativos em 50 pedidos • revisar frete e CAC",
    sources: ["Projeções", "ATLAS", "MERCURY", "TITAN"],
    items: risks.map((r) => ({
      ID: r.ID,
      produto: r.Produto,
      líquido: r["Líquido¹ R$"],
    })),
  };
}
export function validateFeed(value: unknown): Row[] {
  if (!Array.isArray(value) || value.length > 150) throw Error("Feed inválido");
  return value.map((r) => {
    const keys =
      r.kind === "stock"
        ? ["cost", "freight", "stock", "days"]
        : ["volume", "price", "sellers"];
    if (
      !["demand", "stock"].includes(r.kind) ||
      !/^P\d\d$/.test(r.id) ||
      typeof r.market !== "string" ||
      !Number.isFinite(Date.parse(r.date)) ||
      Date.parse(r.date) > Date.now() ||
      keys.some((k) => !Number.isFinite(r[k]) || r[k] < 0) ||
      (r.kind === "stock" && typeof r.supplier !== "string")
    )
      throw Error("Feed inválido");
    return Object.fromEntries(
      ["kind", "market", "id", "supplier", "date", ...keys].map((k) => [
        k,
        r[k],
      ]),
    );
  });
}
