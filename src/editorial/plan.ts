export const formats = {
  feed: { name: "Feed", shape: "4:5", units: "Imagem", seconds: 0 },
  carousel: { name: "Carrossel", shape: "4:5", units: "Quadros", seconds: 0 },
  story: { name: "Story", shape: "9:16", units: "Imagem", seconds: 0 },
  reel: { name: "Reel", shape: "9:16", units: "Vídeo", seconds: 15 },
  vertical: {
    name: "Vídeo vertical",
    shape: "9:16",
    units: "Vídeo",
    seconds: 30,
  },
};
export const focus = {
  shape: "Forma e ritmo",
  type: "Hierarquia tipográfica",
  contrast: "Contraste e cor",
};
export const framing = { detail: "Plano fechado", wide: "Plano aberto" };
export const finish = { fade: "Dissolver", cut: "Corte direto" };
export const experiment = {
  none: "Sem comparação",
  frame: "Enquadramento",
  ending: "Transição final",
};
export const fields = { format: formats, focus, framing, finish, experiment };
export type Plan = {
  format: keyof typeof formats;
  focus: keyof typeof focus;
  framing: keyof typeof framing;
  finish: keyof typeof finish;
  experiment: keyof typeof experiment;
};
export function validPlan(x: any): boolean {
  return (
    !!x &&
    Object.entries(fields).every(
      ([k, set]) => typeof x[k] === "string" && Object.hasOwn(set, x[k]),
    ) &&
    (formats[x.format as keyof typeof formats].seconds > 0 ||
      (x.experiment !== "ending" && x.finish === "cut"))
  );
}
export const brDay = (now: number) =>
  new Date(now - 10800000).toISOString().slice(0, 10);
export function deadline(day: string) {
  if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day)) return 0;
  const end = Date.parse(day + "T00:00:00-03:00") + 86400000;
  return Number.isSafeInteger(end) && brDay(end - 1) === day ? end : 0;
}
export function outline(p: Plan) {
  const f = formats[p.format],
    video = f.seconds > 0;
  const middle = {
    shape: "Alternância de formas abstratas e espaço livre",
    type: "Contraste de escala entre título e área de apoio",
    contrast: "Separação entre fundo e cor de destaque",
  }[p.focus];
  const parts = [
    framing[p.framing] + " · " + focus[p.focus],
    middle,
    video
      ? finish[p.finish] + " para área neutra"
      : "Área neutra reservada à assinatura",
  ];
  const marks = video
    ? f.seconds === 15
      ? [0, 3, 11, 15]
      : [0, 5, 23, 30]
    : [];
  const labels = ["Composição", "Hierarquia", "Fecho"];
  const steps = parts.map((note, i) => ({
    note,
    label: video
      ? marks[i] + "–" + marks[i + 1] + " s"
      : p.format === "carousel"
        ? "Quadro " + (i + 1)
        : labels[i],
  }));
  const pair =
    p.experiment === "frame"
      ? [
          framing[p.framing],
          framing[p.framing === "detail" ? "wide" : "detail"],
        ]
      : p.experiment === "ending"
        ? [finish[p.finish], finish[p.finish === "cut" ? "fade" : "cut"]]
        : null;
  return {
    steps,
    pair,
    metric: video
      ? "Taxa de conclusão"
      : "Preferência de leitura em avaliação consentida",
    hypothesis:
      p.experiment === "ending"
        ? "A transição pode alterar a conclusão."
        : "O enquadramento pode alterar a atenção.",
    video,
  };
}
