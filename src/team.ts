import { finance, type Data, type Row } from "./core.ts";
export const profiles: Record<string, [string, string, string[]]> = {
  NEXUS: [
    "Direção",
    "Planeje ou consolide o objetivo, priorize pendências e sugira uma decisão ao proprietário.",
    ["Resumo", "Riscos"],
  ],
  ATLAS: [
    "Inteligência de mercado",
    "Compare mercados, tendências, público, anúncios e concorrentes. Separe sazonalidade de demanda comprovada.",
    ["Mercados", "Nichos", "Concorrentes"],
  ],
  MERCURY: [
    "Produtos",
    "Compare preços e demanda. Identifique produtos novos, saturação, diferenciais e risco de déficit.",
    ["Ranking", "Ofertas", "Produtos"],
  ],
  TITAN: [
    "Logística",
    "Compare rotas, reputação, frete, prazo e saldo. Prepare checklist de homologação, sem aprovar fornecedor.",
    ["Cotações", "Fornecedores"],
  ],
  APOLLO: [
    "Finanças",
    "Explique cenários calculados, custo de API, margem, CAC e risco. Não recalcule nem invente números.",
    ["Piloto", "Hipóteses"],
  ],
  ORION: [
    "Marketing",
    "Prepare textos, segmentação e teste A/B com critério de parada. Não publique anúncios.",
    ["Produtos", "Concorrentes"],
  ],
  PIXEL: [
    "Design",
    "Descreva direção de arte, composição, paleta, formatos e briefing de página. Não afirme ter produzido uma imagem.",
    ["Produtos", "Nichos"],
  ],
  VISION: [
    "Audiovisual",
    "Escreva roteiro vertical e storyboard com tempos, narração e demonstração realista. Não prometa vídeo produzido.",
    ["Produtos", "Ofertas"],
  ],
  IRIS: [
    "Atendimento",
    "Classifique o pedido de suporte, consulte orientações e componha um rascunho sem dados pessoais. Escale disputas e reembolsos.",
    ["Riscos", "Método"],
  ],
  SENTINEL: [
    "Auditoria",
    "Confira origem, conflitos, riscos, permissões, consumo e lacunas. Sinalize decisões sem evidência.",
    ["Riscos", "Método"],
  ],
};
export const people = Object.keys(profiles);
export const webActors = ["ATLAS", "MERCURY", "TITAN", "ORION"];
export const steps = [
  "NEXUS",
  "ATLAS",
  "MERCURY",
  "TITAN",
  "APOLLO",
  "SENTINEL",
  "NEXUS",
];
export function clock(now: number) {
  return new Date(now - 10800000).toISOString().slice(0, 16);
}
export function schedule(ops: Row[], now: number) {
  const day = clock(now).slice(0, 10);
  const daily = ops
    .filter(
      (o) =>
        o.enabled &&
        o.times &&
        Math.floor(Date.parse(day) / 86400000) % o.frequency === 0,
    )
    .flatMap((o) =>
      o.times.split(",").map((at: string, i: number) => ({
        actor: o.name,
        at,
        kind: o.name === "NEXUS" && i ? "Relatório" : "Rotina",
      })),
    )
    .sort((a, b) => a.at.localeCompare(b.at) || a.actor.localeCompare(b.actor));
  return daily.map((s, i) => ({
    ...s,
    run: "day-" + day,
    id: day + "-" + s.actor + "-" + s.at,
    due: Date.parse(day + "T" + s.at + ":00-03:00"),
    parents: daily
      .slice(0, i)
      .filter((v) => v.at < s.at)
      .map((v) => day + "-" + v.actor + "-" + v.at),
  }));
}
export function local(t: Row, d: Data, context: Row[], metrics: Row) {
  const a = t.actor,
    requested = t.goal.toUpperCase().match(/\bP\d{2}\b/)?.[0],
    sku = requested || "P01";
  const chosen = (list: Row[]) => list.find((r) => r.ID === sku);
  const product = chosen(d.Produtos || [])?.Produto || sku;
  const parentResults = context.map(
    (r) => r.actor + " • " + r.answer.slice(0, 260),
  );
  let answer = "",
    items: any[] = [];
  switch (a) {
    case "NEXUS":
      answer =
        t.kind === "Plano"
          ? "Plano de pesquisa • " + steps.slice(1).join(" → ")
          : parentResults.length
            ? "Consolidação das entregas. Validar as lacunas antes de investir."
            : "Prioridades da pesquisa importada";
      items = parentResults.length ? parentResults : d.Resumo.slice(0, 3);
      break;
    case "ATLAS":
      answer =
        "Referência histórica para " +
        t.market +
        ". Sem série nova não há confirmação de crescimento.";
      items = [
        ...d.Mercados.filter((r) => r.Mercado === t.market),
        ...d.Nichos.slice(0, 3),
        ...d.Concorrentes.slice(0, 2),
      ];
      break;
    case "MERCURY":
      answer =
        "Ranking recalculado pelas notas da pesquisa • " +
        d.Ofertas.length +
        " ofertas históricas";
      items = d.Ranking.map((r) => {
        const values = d.Ofertas.filter((x) => x.ID === r.ID).map(
          (x) => x["Preço exibido R$"],
        );
        return {
          id: r.ID,
          nome: r.Produto,
          pontos: Object.entries(r)
            .filter(([k]) => /\/(10|15|20)$/.test(k))
            .reduce((s, [, v]) => s + Number(v), 0),
          mínimo: values.length ? Math.min(...values) : null,
          máximo: values.length ? Math.max(...values) : null,
          confiança: r.Confiança,
        };
      }).sort((a, b) => b.pontos - a.pontos);
      break;
    case "TITAN":
      items = d.Cotações.filter((r) => r.ID === sku);
      answer =
        sku +
        " • " +
        items.length +
        " referências. Validar nota fiscal, amostra, saldo, frete e logística reversa.";
      break;
    case "APOLLO": {
      const p = chosen(d.Piloto),
        q = Math.min(
          10000,
          Number(t.goal.match(/(\d+)\s*(?:pedidos|vendas)/i)?.[1]) || 50,
        );
      if (!p) {
        answer = "Sem hipótese financeira para " + sku;
        break;
      }
      items = d.Hipóteses.map((h) => {
        const f = finance(p, h, q);
        return {
          cenário: h.Cenário,
          pedidos: q,
          receita: f.revenue,
          contribuição: f.mc,
          lucro: f.profit,
          CAC: f.cac,
          ROAS: f.roas,
          giro: f.cash,
          CACmáximo: f.max,
        };
      });
      answer =
        "Simulação de " +
        p.Produto +
        " em " +
        q +
        " pedidos • resultado base R$ " +
        items[1].lucro.toFixed(2) +
        " • IA do mês USD " +
        metrics.usd.toFixed(5) +
        " contabilizada separadamente";
      break;
    }
    case "ORION":
      answer = "Rascunho A/B • " + product;
      items = [
        "A • Demonstrar o problema: " +
          chosen(d.Produtos)?.["Função e problema"],
        "B • " + chosen(d.Produtos)?.["Falha a testar"],
        "Comparar conversão para o mesmo público, sem ativar campanha.",
      ];
      break;
    case "PIXEL":
      answer = "Briefing visual • " + product;
      items = [
        "Formato 4:5, fundo marfim, contraste grafite, objeto central",
        "Detalhe em escala real: " + chosen(d.Produtos)?.["Falha a testar"],
        "Produção de imagem pendente",
      ];
      break;
    case "VISION":
      answer = "Storyboard de 15 segundos • " + product;
      items = [
        "0–3s • " + chosen(d.Produtos)?.["Função e problema"],
        "3–11s • demonstrar " + chosen(d.Produtos)?.["Falha a testar"],
        "11–15s • comparar resultado e mostrar medidas",
      ];
      break;
    case "IRIS": {
      const urgent = /reembols|defeito|fraude|cancel|danific/i.test(t.goal);
      answer = urgent
        ? "Revisão humana necessária • reclamação"
        : "Rascunho de atendimento • acompanhamento";
      items = [
        urgent
          ? "Vamos encaminhar o caso para análise. Preserve a embalagem e o comprovante."
          : "Confira a confirmação da compra e o rastreio no e-mail do pedido. Não envie sua senha.",
      ];
      break;
    }
    case "SENTINEL":
      answer =
        "Auditoria de evidências e permissões • " +
        context.length +
        " entregas recebidas";
      items = [
        metrics,
        ...context.map((r) => ({
          autor: r.actor,
          fontesExternas: r.sources?.filter((s: Row) => s.url).length || 0,
          alerta: r.sources?.some((s: Row) => s.url)
            ? "Conferir validade"
            : "Sem evidências externas",
        })),
        ...d.Riscos.slice(0, 2),
      ];
      break;
  }
  if (["TITAN", "APOLLO", "ORION", "PIXEL", "VISION"].includes(a) && !requested)
    answer = "Exemplo sobre P01 da base histórica. " + answer;
  if (["ORION", "PIXEL", "VISION"].includes(a) && !chosen(d.Produtos))
    return { answer: "Produto ausente da base", items: [] };
  return { answer, items };
}
