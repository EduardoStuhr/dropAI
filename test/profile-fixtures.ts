// Only synthetic local data. The location label must never enter a provider request.
import type { DatabaseSync } from "node:sqlite";
export const store = "fixture.invalid";
export function emptyCatalog(db: DatabaseSync) {
  const now = Date.now();
  db.prepare(
    "INSERT INTO shop_runs(store,run,version,started,finished,watermark,state,policy,pages) VALUES(?,'demo','2026-10',?,?,0,'complete',?,5)",
  ).run(store, now, now, JSON.stringify({ locations: true }));
  db.prepare("INSERT INTO shop_active VALUES(?,'demo')").run(store);
  db.prepare("INSERT INTO shop_rows VALUES(?,'demo','locations','demo',?)").run(
    store,
    JSON.stringify({ name: "LOCAL_PRIVADO_SINTETICO", active: true }),
  );
}
export const matrix = [
  [
    "NEXUS",
    "trace",
    "fila",
    "Fila: análise em curso — decisão pendente de revisão humana.",
    "revisar",
  ],
  [
    "ATLAS",
    "evidence",
    "mala",
    "Referências de varejo: há preços observados, mas a demanda segue sem prova.",
    "sem_prova",
  ],
  [
    "MERCURY",
    "catalog",
    "retrato",
    "Catálogo completo: 0 produtos, 0 variantes, 0 níveis de estoque e 1 local — disponibilidade N/D.",
    "sem_prova",
  ],
  [
    "TITAN",
    "supplier",
    "C4",
    "CJ indisponível: a variante C4 não tem referência em cache; frete e prazo N/D.",
    "sem_prova",
  ],
  [
    "APOLLO",
    "economics",
    "mala",
    "Margem de contribuição: N/D — faltam custos de aquisição e frete.",
    "sem_prova",
  ],
  [
    "ORION",
    "evidence",
    "cabos",
    "Hipótese A/B: organização ou praticidade? Sem campanha publicada.",
    "revisar",
  ],
  [
    "PIXEL",
    "evidence",
    "rolo",
    "Direção de arte: fundo claro, contraste azul e foco no objeto — apenas texto.",
    "revisar",
  ],
  [
    "VISION",
    "evidence",
    "cabos",
    "Roteiro textual: 0–5 s, cena de abertura; 5–15 s, detalhe do estojo. Sem vídeo renderizado.",
    "revisar",
  ],
  [
    "IRIS",
    "trace",
    "fila",
    "Atendimento: triagem pendente; nenhuma mensagem enviada.",
    "revisar",
  ],
  [
    "SENTINEL",
    "evidence",
    "mala",
    "Risco: preço de varejo não comprova custo, estoque ou qualidade.",
    "risco",
  ],
] as const;
// Synthetic R2 only. Choose the first allowed check for every required topic.
export function reviewedMessage(body: any, answer?: string) {
  const fields = body.text.format.schema.properties;
  const item = message(answer ?? fields.answer.enum[0], "sem_prova");
  const out = JSON.parse(item.content[0].text);
  for (const k of Object.keys(fields))
    if (!Object.hasOwn(out, k)) out[k] = fields[k].enum[0];
  item.content[0].text = JSON.stringify(out);
  return item;
}
export function message(answer: string, verdict: string) {
  return {
    type: "message",
    status: "completed",
    role: "assistant",
    content: [
      {
        type: "output_text",
        text: JSON.stringify({ answer, verdict }),
        annotations: [],
      },
    ],
  };
}

// Invented descriptions for the reported objectives. Only the usage counts are historical.
export const creativeCases = [
  {
    actor: "PIXEL",
    goal: "Proponha uma direção visual textual para o organizador de mala com as limitações das evidências.",
    answer:
      "A luz-chave suave destaca os volumes do organizador sobre fundo claro.\r\nAs referências não confirmam material ou acabamento.",
    usage: [
      [319, 19, 79],
      [370, 66, 124],
    ],
  },
  {
    actor: "VISION",
    goal: "Descreva um conceito audiovisual textual e suas limitações sem afirmar resultados de vendas.",
    answer:
      "A cena abre sobre a mala e a câmera gira 90° até o detalhe do fecho.\nO som grave acompanha o corte, sem previsão de vendas.",
    usage: [
      [313, 19, 77],
      [364, 53, 113],
    ],
  },
] as const;
