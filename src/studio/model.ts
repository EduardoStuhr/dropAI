// Public, non-publishable design examples. No connection with Shopify tables.
export const revision = "007A.1";
export const letters = ["A", "B", "C"] as const;
export type Concept = (typeof letters)[number];
export const concepts = {
  A: {
    name: "Véora",
    tone: "Editorial",
    face: "Bodoni Moda",
    colors: ["#34251F", "#AD5839", "#F6EFE4", "#626D54"],
    headline: "O lugar das pequenas coisas.",
    intro: "Uma pausa para olhar os objetos que atravessam o dia com a gente.",
    audience:
      "Pessoas que escolhem objetos pelo desenho e gostam de descobrir histórias.",
    voice: "Contida, contemplativa e próxima.",
    value: "Curadoria por cenas do cotidiano, da casa aos dias fora.",
    art: "Natureza-morta vetorial. Luz lateral, sombras de folhas, serifas finas e grandes margens.",
    plus: "Abre espaço para novas categorias com uma narrativa própria.",
    minus:
      "A atmosfera pode esconder detalhes. Toda ficha precisa de vistas claras.",
  },
  B: {
    name: "VINC·O",
    tone: "Técnico",
    face: "Space Grotesk",
    colors: ["#112436", "#124CC7", "#F7F9F6", "#D4F776"],
    headline: "Índice de objetos",
    intro: "Escolha uma função e examine cada desenho por partes.",
    audience:
      "Pessoas que gostam de comparar alternativas e consultar detalhes antes de escolher.",
    voice: "Direta, precisa e sistemática.",
    value:
      "Navegação por função, com uma leitura rápida das lacunas de cada ficha.",
    art: "Desenho técnico sem escala, grade, numeração monoespaçada e cortes de azul intenso.",
    plus: "A estrutura deixa evidentes os dados que faltam.",
    minus:
      "Uma linguagem técnica pode sugerir precisão indevida. Desenhos são conceituais.",
  },
  C: {
    name: "Pompilu",
    tone: "Lúdico",
    face: "Baloo 2",
    colors: ["#302046", "#FFD85A", "#FFC6DA", "#B4DFB4"],
    headline: "Cada coisa no seu cantinho!",
    intro:
      "Uma coleção desenhada para brincar com a ideia de pôr a vida em ordem.",
    audience: "Quem gosta de cor, leveza e pequenos rituais cotidianos.",
    voice: "Bem-humorada, espontânea e acolhedora.",
    value: "Descoberta visual de objetos para rotinas diferentes.",
    art: "Recortes de papel, traços de tinta, rostos e adesivos em composições assimétricas.",
    plus: "Personagens dão continuidade à marca entre categorias.",
    minus: "O tom descontraído pode afastar quem prefere sobriedade.",
  },
};
export const drafts = [
  {
    slug: "mala",
    name: "Organizador de mala",
    category: "Organização",
    line: "Seis peças em uma composição de viagem.",
    note: "Composição das seis peças e formato de cada uma.",
    refs: ["mala"],
  },
  {
    slug: "cabos",
    name: "Estojo de cabos",
    category: "Acessórios",
    line: "Um estudo de como reunir cabos e acessórios.",
    note: "Divisórias, fecho e compatibilidade com acessórios.",
    refs: ["cabos"],
  },
  {
    slug: "rolo",
    name: "Rolo tira-pelos",
    category: "Cuidados",
    line: "Conceito de rolo reutilizável para a rotina da casa.",
    note: "Reutilização, conservação e adequação aos tecidos.",
    refs: ["rolo"],
  },
  {
    slug: "dupla",
    name: "Kit mala + cabos",
    category: "Conjuntos",
    line: "Duas ideias na mesma composição. Organizador de mala e estojo de cabos.",
    note: "Composição não validada. Envio conjunto e economia não comprovados.",
    refs: ["mala", "cabos"],
  },
].map((p, i) => ({
  ...p,
  id: "DEMO-0" + (i + 1),
  sku: "DEMO-OBJ-0" + (i + 1),
  version: revision,
  status: "Rascunho",
  review: "Pendente",
  source: "Referências documentais 006A",
  publishable: false as const,
}));
export const common = [
  "Especificações, materiais e dimensões",
  "Variantes e cuidados",
  "Garantias, trocas e devoluções",
  "Privacidade e atendimento",
  "Tributos, documento fiscal e logística",
];
export const pages = [
  "inicio",
  "catalogo",
  "sobre",
  "ajuda",
  "comparar",
  "revisao",
  "fontes",
  ...drafts.map((p) => p.slug),
];
export const topics = [
  "Identidade",
  "Página inicial",
  "Catálogo",
  "Ficha • mala",
  "Ficha • cabos",
  "Ficha • rolo",
  "Ficha • kit",
  "Sobre",
  "Ajuda",
];
export const decisions = [
  "Solicitar alteração",
  "Rejeitar design",
  "Aprovar design",
];
export const reasons = [
  "Hierarquia visual",
  "Legibilidade",
  "Consistência de marca",
  "Clareza do texto",
  "Acessibilidade",
  "Aderência ao conceito",
];
export const comments = [
  "Rever contraste",
  "Ajustar espaçamento",
  "Simplificar linguagem",
  "Rever ilustração",
  "Conferir pendências",
  "Manter esta versão",
];
export function route(hash: string) {
  const [prefix, key, path, arg] = hash.split("/");
  const concept = letters.find((x) => x === key) ?? "A";
  return {
    studio: prefix === "#estudio",
    concept,
    path: pages.includes(path) ? path : "comparar",
    arg: arg || "",
  };
}
export function filterDrafts(q: string, category: string) {
  const clean = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  return drafts.filter(
    (d) =>
      (!category || d.category === category) &&
      clean([d.name, d.category, d.sku, d.line].join(" ")).includes(clean(q)),
  );
}
