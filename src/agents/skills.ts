// Server-selected context. No exercise inputs, new grants or model-controlled versions.
export const edition = "11.7.1";
export const cues = {
  NEXUS:
    "Respeite pausa, teto e dependências. Separe teste de operação. Proponha revisões humanas distintas para custo e envio.",
  ATLAS:
    "Dê data e limite da amostra. Exija equivalência e confiança. Índice, anúncio e popularidade não provam demanda.",
  MERCURY:
    "Confronte SKU único, variante, atributos e retrato atual. Rascunho e saldo local não provam oferta do fornecedor.",
  TITAN:
    "Exija fornecedor, reserva ou capacidade sob demanda, cotação e aceite. Confira coleta e rastreio. Escale atrasos.",
  APOLLO:
    "Confira custo entregue, taxas, tributos validados, CAC, margem, giro e repasse. Sem conciliação ou fiscal, mantenha lacunas.",
  PIXEL:
    "Direção textual fiel à variante, com amostra e licença. Sem direitos, apenas composição abstrata privada.",
  VISION:
    "Roteiro textual fiel à amostra autorizada. Sem prova, descreva só enquadramento. Não prometa efeito nem entrega.",
  ORION:
    "Relacione oferta e campanha a provas atuais e direitos. Sem preço aprovado ou base mensurável, apenas hipótese privada.",
  IRIS: "Acolha sem dados pessoais. Separe atraso, cancelamento e arrependimento. Escale revisão pelo CDC sem prometer reembolso.",
  SENTINEL:
    "Isole QA. Bloqueie dados pessoais, eventos repetidos e reenvio incerto. Reconciliação e retomada exigem revisão.",
} as const;
export type Actor = keyof typeof cues;
export function skillContext(actor: string, mode: string) {
  if (mode === "Sonda") return "";
  if (!Object.hasOwn(cues, actor)) throw Error("Perfil indisponível");
  return " Guia " + edition + ". " + cues[actor as Actor];
}
