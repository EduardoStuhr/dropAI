import {
  credit,
  disclosure,
  version,
  scenes,
  experiment,
  type Campaign,
} from "./plan.ts";
export const consulted = "2026-12-28";
export const references = [
  [
    "CDC • arts. 36 a 38",
    "Identificação da publicidade, veracidade e comprovação.",
    "https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm",
  ],
  [
    "CONAR • art. 27",
    "Apresentação verdadeira, incluindo depoimentos e condições.",
    "https://www.conar.org.br/pdf/codigo-conar-2021_6pv.pdf#page=13",
  ],
  [
    "LGPD • art. 6º",
    "Finalidade e necessidade. Nenhuma coleta nesta demonstração.",
    "https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm",
  ],
];
const rules: [string, RegExp][] = [
  [
    "Depoimento ou avaliação",
    /depoimento|estrelas?|clientes? (diz|aprova|satisfeit)|eu (usei|comprei|testei)|recomendo|★★★★★/,
  ],
  [
    "Oferta ou preço",
    /r\s*\$|desconto|gr[aá]tis|oferta|compre|promo[cç]|\d+\s*%|\breais\b/,
  ],
  [
    "Escassez",
    /[uú]ltim[ao]s? (unidades?|chance|vagas?)|s[oó] hoje|esgotando|corra|estoque limitado/,
  ],
  [
    "Resultado ou benefício",
    /garant|comprovad|elimina|economiz|resolve|infal[ií]vel|remove|reduz|funciona|efic[aá]|melhor|antes e depois|sem esfor[cç]o/,
  ],
  [
    "Especificação",
    /imperme[aá]vel|poli[eé]ster|algod[aã]o|\d+\s*(cm|kg|mm|peças?)/,
  ],
  [
    "Marca ou endosso",
    /®|™|oficial|parceria|patrocinad|nike|apple|adidas|marca de terceiros/,
  ],
  [
    "Dados pessoais ou contato",
    /@|whats|telefone|e-?mail|cpf|(?:\d[\s.()+-]*){8,}|https?:|cadastre/,
  ],
];
export function flags(text: string) {
  const clean = text.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
  return rules.filter(([, r]) => r.test(clean)).map(([name]) => name);
}
export function audit(x: Campaign, reviewed = false) {
  const claims = flags(
    [
      x.title,
      x.hook,
      x.caption,
      x.cta,
      x.product.name,
      experiment(x).b,
      ...scenes(x).flatMap((s) => [s.text, s.voice, s.direction]),
    ].join(" "),
  );
  const issues = [...claims];
  if (x.credit !== credit) issues.push("Licença ou origem ausente");
  if (x.disclosure !== disclosure) issues.push("Transparência ausente");
  if (x.version !== version) issues.push("Versão divergente");
  const blockers = [...issues];
  if (!x.evidence) blockers.push("Sem evidência comercial");
  if (!reviewed) blockers.push("Sem revisão válida do rascunho");
  blockers.push("Publicação e gastos desabilitados na 008A");
  return {
    claims,
    issues,
    blockers,
    classification: claims.length
      ? "Possível alegação"
      : "Conceito ilustrativo • triagem limitada",
    draftEligible: issues.length === 0,
    canPublish: false as const,
  };
}
