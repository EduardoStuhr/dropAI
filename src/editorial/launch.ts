import type { Row } from "../core.ts";
import { dossiers, localIndex } from "../agents/dossiers.ts";
import { formats } from "./plan.ts";

// Only internal milestones. There is no authoritative release date or
// product/asset rights registry yet. Neither can be supplied by the client.
const milestones = [
  [
    -14,
    "ORION",
    "Separar público hipotético de demanda comprovada e conferir ficha.",
  ],
  [
    -10,
    "PIXEL",
    "Solicitar referência fiel e licença documentada para a variante.",
  ],
  [
    -7,
    "VISION",
    "Conferir sequência de planos, fidelidade do item e direitos de áudio.",
  ],
  [
    -3,
    "SENTINEL",
    "Conferir direitos, privacidade e aprovações conjuntas de estratégia e peças.",
  ],
  [0, "NEXUS", "Exigir decisão expressa de lançamento. Nenhuma postagem."],
  [1, "ORION", "Revisar disponibilidade de provas de conversão. Sem coleta."],
  [
    7,
    "APOLLO",
    "Separar testes, captura, devoluções e liquidação antes de atribuir resultado.",
  ],
] as const;
const conversion = [
  ["view_item", "Visualização consentida da variante"],
  ["add_to_cart", "Inclusão confirmada e sem duplicação"],
  ["begin_checkout", "Início válido, excluindo testes"],
  ["purchase", "Compra única, não teste, com captura conciliada"],
  ["refund", "Estorno efetivo vinculado à compra, sem duplicar reversão"],
] as const;
export function launchProjection(
  tasks: Row[],
  structure: Row | null,
  offline: boolean,
  now = Date.now(),
) {
  const view = dossiers(tasks, offline, now);
  const reviewed =
    structure?.active === true &&
    structure.expires > now &&
    Object.hasOwn(formats, structure.format);
  const outline = reviewed
    ? {
        version: structure!.version,
        format: formats[structure!.format as keyof typeof formats].name,
        expires: structure!.expires,
      }
    : null;
  const cards = view.cards
    .filter((x) => x.kind === "product" && x.monitor.reviewBy > now)
    .map((card) => {
      const last = card.observations[0];
      // This is a reference to a cited card only. No automatic association
      // with candidate_checks, Shopify, supplier or style by name/position.
      const gaps = [
        ...(!card.sku ? ["SKU ausente"] : []),
        ...(card.conflicts.length ? ["Conflito entre observações"] : []),
        ...(last.availability === "indisponivel_anunciado"
          ? ["Indisponibilidade anunciada"]
          : []),
        "Sem aceite comercial da variante",
        "Licença específica e fidelidade visual pendentes",
      ];
      return {
        name: card.name,
        supplier: card.supplier,
        sku: card.sku,
        at: last.at,
        until: card.monitor.reviewBy,
        agent: last.actor,
        ref: last.run,
        gaps,
        approved: false,
        assetRights: null,
        productBrief: null,
        preparation: [
          {
            actor: "ORION",
            text: card.sku
              ? "Validar correspondência do código, demanda e condições antes de redigir uma oferta."
              : "Identificar a variante. Sem oferta, preço ou alegação de demanda.",
          },
          {
            actor: "PIXEL",
            text: card.conflicts.length
              ? "Resolver os conflitos da ficha antes de definir o enquadramento."
              : "Planejar detalhe e vista geral apenas com referência autorizada da mesma cor e variante.",
          },
          {
            actor: "VISION",
            text:
              last.availability === "indisponivel_anunciado"
                ? "Reter o roteiro até revalidar a disponibilidade."
                : "Planejar abertura, detalhe e fecho sem promessas. Conferir direitos de imagem, voz e áudio.",
          },
        ],
      };
    });
  return {
    verdict: "NO-GO",
    asOf: now,
    releaseDate: null,
    social: false,
    tracking: false,
    render: false,
    offline,
    outline,
    cards,
    held: view.held,
    calendar: milestones.map(([offset, actor, check]) => ({
      offset,
      actor,
      check,
      day: null,
    })),
    media: [
      {
        kind: "Conceito editorial",
        state: outline ? "Estrutura revisada" : "Estrutura sem revisão vigente",
        rights: "Somente estrutura",
      },
      {
        kind: "Referência física",
        state: "Imagem da variante N/D",
        rights: "Licença e origem pendentes",
      },
      {
        kind: "Imagem gerada",
        state: "Sem geração neste módulo",
        rights: "Sem prova de fidelidade ou licença",
      },
      {
        kind: "Vídeo gerado",
        state: "Sem renderização neste módulo",
        rights: "Uso de imagem e áudio pendente",
      },
    ],
    events: conversion.map(([type, proof]) => ({
      type,
      proof,
      count: null,
      send: false,
    })),
  };
}
export async function privateLaunch(db: D1Database, entry: Row | undefined) {
  const tasks = await localIndex(db);
  return launchProjection(tasks, entry ?? null, false);
}
