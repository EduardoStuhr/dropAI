// Private triage only. No transport, task scheduling or transaction capabilities.
import type { Row } from "../core.ts";

export const requirements = [
  [
    "1.4",
    "Disponibilidade",
    "TITAN e MERCURY",
    "Confirmar SKU, variante, cor, tamanho, quantidade ou capacidade sob demanda, reposição, reserva e descontinuação. Exigir fonte operacional vigente.",
  ],
  [
    "1.5",
    "Custo de aquisição",
    "TITAN e APOLLO",
    "Obter cotação por unidade, moeda e data com quantidade mínima, descontos, processamento, personalização, embalagem e adicionais. Preço anunciado não fecha custo.",
  ],
  [
    "1.6",
    "Frete e prazo",
    "TITAN",
    "Conferir Norte, Nordeste, Centro-Oeste, Sudeste e Sul, origem, destino autorizado, quantidade, transportadora, serviço, preparo, postagem, entrega, rastreio, exclusões, reversa e frete grátis.",
  ],
  [
    "1.7",
    "Políticas",
    "TITAN, IRIS e SENTINEL",
    "Revisar regras datadas de troca, devolução, garantia, defeito, extravio, atraso, cancelamento, reembolso, frete reverso, nota fiscal, embalagem e marca. Validar obrigações com o responsável.",
  ],
  [
    "1.8",
    "Ficha e seleção",
    "MERCURY, APOLLO e NEXUS",
    "Exigir os 15 campos comprovados para a mesma variante e janela, sem conflito, antes de submeter a seleção à revisão humana.",
  ],
  [
    "1.9",
    "Vínculo Shopify",
    "MERCURY e TITAN",
    "Exigir SKU exato e único, variante, fornecedor, localização e responsável logístico únicos. Conferir estoque, frete, roteamento e rastreio em rascunho sem escrever na loja.",
  ],
  [
    "1.10",
    "Estoque e disponibilidade",
    "SENTINEL e NEXUS",
    "Revalidar fontes, preço, margem e falhas do fornecedor antes de qualquer decisão. Agendamento e escrita dependem de homologação e autorização separadas.",
  ],
] as const;
export const fields = {
  name: "Nome do produto",
  sku: "SKU",
  supplier: "Fornecedor",
  demand: "Demanda comprovada",
  acquisition: "Custo de aquisição",
  freight: "Custo de frete",
  sale: "Preço de venda",
  contribution: "Margem de contribuição",
  availability: "Disponibilidade",
  delivery: "Prazo de entrega",
  images: "Imagens reais",
  specs: "Especificações",
  returns: "Política de devolução",
  fiscal: "Documentação fiscal",
  logistics: "Integração logística",
} as const;

export function watchCard(card: Row, now: number) {
  const entries: Row[] = card.observations;
  const latest = entries[0];
  const product = card.kind === "product";
  // A public citation can identify a lead, never satisfy a commercial criterion.
  const sheet = product
    ? Object.fromEntries(
        Object.keys(fields).map((k) => [
          k,
          k === "name" || k === "supplier" || (k === "sku" && !!card.sku)
            ? "citado"
            : null,
        ]),
      )
    : null;
  const flags: string[] = [];
  if (card.conflicts.length) flags.push("Divergência entre observações");
  if (product && !card.sku) flags.push("Variante sem SKU");
  const simultaneous = entries.filter((x) => x.at === latest.at);
  if (simultaneous.length > 1) flags.push("Observações simultâneas");
  if (
    product &&
    simultaneous.some((x) => x.availability === "indisponivel_anunciado")
  )
    flags.push("Indisponibilidade anunciada");
  if (
    product &&
    simultaneous.some((x) => x.availability === "sem_prova") &&
    entries.some((x) => x.availability !== "sem_prova")
  )
    flags.push("Última observação sem informação de disponibilidade");
  if (
    product &&
    latest.priceKind === "sem_preco" &&
    entries.some((x) => x.priceKind !== "sem_preco")
  )
    flags.push("Citação mais recente sem preço");
  const reviewBy = Math.min(...entries.map((x) => x.until));
  if (reviewBy - now <= 3600000) flags.push("Revisar em até uma hora");

  // Only compare consecutive observations on the same single page for the
  // same exact SKU and same price type. No interpolation across gaps.
  let priceSignal = null;
  const prior = entries[1];
  if (
    product &&
    card.sku &&
    prior &&
    !card.conflicts.includes("identidade") &&
    latest.at > prior.at &&
    entries[2]?.at !== prior.at &&
    latest.page &&
    prior.page === latest.page &&
    latest.priceKind === prior.priceKind &&
    ["aquisicao", "varejo"].includes(latest.priceKind) &&
    latest.cents !== prior.cents
  ) {
    priceSignal = {
      kind: latest.priceKind,
      previousAt: prior.at,
      currentAt: latest.at,
      differenceCents: latest.cents - prior.cents,
    };
    flags.push("Preços citados diferentes");
  }
  return {
    sheet,
    flags,
    reviewBy,
    priceSignal,
    next: card.conflicts.length
      ? "Reconciliar as fontes com SENTINEL"
      : !product
        ? "Conferir fornecedor e políticas com TITAN"
        : !card.sku
          ? "Verificar variante com MERCURY"
          : "Confirmar disponibilidade diretamente na fonte com TITAN",
    mapping: null,
    supplierHealth: null,
    capacity: null,
    shortlist: false,
    approved: false,
    automation: false,
  };
}
