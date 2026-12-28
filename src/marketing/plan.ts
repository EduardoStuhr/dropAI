import { letters, concepts, drafts, type Concept } from "../studio/model.ts";
import { budgets } from "./finance.ts";
export const version = "008A.1";
export const products = drafts.filter((p) => p.refs.length === 1);
export const strategies = {
  A: [
    "Caderno de cenas",
    "O excesso de informação pode dispersar o olhar.",
    "Descobrir uma história em cada detalhe.",
    "O contexto pode esconder o objeto.",
    "Alternar cenas amplas com recortes e perguntas em primeira pessoa.",
  ],
  B: [
    "Arquivo de formas",
    "É difícil separar informação de suposição.",
    "Consultar referências de forma direta.",
    "O desenho técnico pode parecer uma especificação.",
    "Mostrar um índice numerado e declarar que nada está em escala.",
  ],
  C: [
    "Clube dos objetos",
    "Catálogos impessoais podem parecer distantes.",
    "Reconhecer situações da rotina pelo humor.",
    "O tom pode parecer infantil.",
    "Criar diálogos entre personagens para um público adulto.",
  ],
};
export const channels = [
  [
    "Instagram",
    "Reels",
    "Descoberta",
    "Abrir com uma pergunta e terminar em quadro legível.",
    "Taxa de conclusão",
  ],
  [
    "TikTok",
    "Vertical",
    "Descoberta",
    "Primeiro plano intrigante. Revelar a silhueta em 15 a 60 s.",
    "Retenção aos 3 s",
  ],
  [
    "Facebook",
    "Feed",
    "Consideração",
    "Contextualizar a cena em uma legenda e apresentar a ilustração.",
    "Taxa de leitura",
  ],
  [
    "Instagram",
    "Stories",
    "Interesse",
    "Três telas com uma escolha visual sem enquete ou coleta.",
    "Retenção na última tela",
  ],
  [
    "Google",
    "Pesquisa",
    "Intenção",
    "Estrutura de termo descritivo e título. Sem URL, lance ou anúncio.",
    "CTR",
  ],
  [
    "Instagram",
    "Carrossel",
    "Consideração",
    "Abrir com o desenho, recortar um detalhe e fechar com o conjunto.",
    "Avanço ao terceiro quadro",
  ],
  [
    "Google",
    "Shopping",
    "Intenção",
    "Esquema de título e categoria. Sem feed, preço, disponibilidade ou envio.",
    "CTR",
  ],
  [
    "Facebook",
    "Banner",
    "Interesse",
    "Uma pergunta curta em faixa horizontal com respiro lateral.",
    "Taxa de leitura",
  ],
];
export const actions = [
  "Comparar desenhos",
  "Examinar o detalhe",
  "Explorar a cena",
];
export const angles = [
  [
    "Bagagem em camadas",
    "O que vai primeiro?",
    "Camadas da mala",
    "Quem entra primeiro?",
    "Uma mala aberta no papel.",
    "Sobrepor as silhuetas do conjunto.",
    "Que ordem você desenharia?",
    15,
  ],
  [
    "Mapa de partida",
    "Na véspera da viagem",
    "Rotas no papel",
    "Bora traçar um mapa?",
    "Uma linha sai do canto da página.",
    "Seguir um caminho entre os desenhos da mala.",
    "Onde terminaria esse caminho?",
    30,
  ],
  [
    "Inventário de cores",
    "Tons de partida",
    "Paleta em trânsito",
    "Qual cor vai junto?",
    "Uma cor aparece antes da mala.",
    "Alternar manchas e o desenho do organizador.",
    "Que cor lembra uma partida?",
    45,
  ],
  [
    "O fio da história",
    "Um fio pela mesa",
    "Trajeto do cabo",
    "Cadê a outra ponta?",
    "Um traço atravessa a mesa.",
    "Contornar o estojo com uma curva.",
    "Onde a linha encontra a borda?",
    60,
  ],
  [
    "Mesa vista de cima",
    "Uma pausa na mesa",
    "Mesa em planta",
    "A mesa virou palco!",
    "Um retângulo entra em quadro.",
    "Girar o desenho do estojo sobre o papel.",
    "Que outro objeto entraria em cena?",
    15,
  ],
  [
    "Contorno oculto",
    "Entre linhas",
    "Silhueta em foco",
    "Adivinha o desenho!",
    "Só uma curva está à vista.",
    "Revelar o estojo de cabos pela sombra.",
    "Você imaginou essa forma?",
    30,
  ],
  [
    "Ritmo circular",
    "Um gesto circular",
    "Eixo e curva",
    "Uma volta no papel",
    "Um círculo vira personagem.",
    "Desenhar o perfil do rolo sem contato com tecido.",
    "Que movimento o desenho sugere?",
    45,
  ],
  [
    "Pausa no sofá",
    "Cena de domingo",
    "Objeto em contexto",
    "O sofá tem visita!",
    "O canto do sofá vira cenário.",
    "Posicionar o rolo ao lado de uma almofada ilustrada.",
    "Onde ficaria essa cena na sua casa?",
    60,
  ],
  [
    "Estudo de padrões",
    "Marcas no papel",
    "Sequência gráfica",
    "Bolinhas à solta!",
    "Pontos se espalham pela página.",
    "Repetir o contorno do rolo como uma estampa.",
    "Qual padrão você desenharia?",
    15,
  ],
] as const;
export const formats = [
  "Feed",
  "Carrossel",
  "Story",
  "Capa de reel",
  "Banner",
] as const;
export type Format = (typeof formats)[number];
export function assetFormat(format: string): Format {
  return format === "Stories"
    ? "Story"
    : ["Vertical", "Reels"].includes(format)
      ? "Capa de reel"
      : ["Pesquisa", "Banner"].includes(format)
        ? "Banner"
        : format === "Carrossel"
          ? "Carrossel"
          : "Feed";
}
export const credit =
  "SVG próprio 007A + composição 008A • fontes OFL 1.1 • Lucide local";
export const disclosure = "DEMO • Rascunho • Ilustração";
export function campaign(brand: Concept, index: number) {
  const day = index + 1,
    idea = index % angles.length,
    p = products[Math.floor(idea / 3)],
    a = angles[idea],
    b = letters.indexOf(brand);
  const [channel, format, goal, approach, metric] =
    // Rotate each product through all eight channel/format pairs over three cycles.
    channels[
      (Math.floor(index / angles.length) * 3 +
        (idea % 3) +
        [0, 6, 3][Math.floor(idea / 3)]) %
        channels.length
    ];
  const id = "M8-" + brand + "-" + String(day).padStart(2, "0"),
    title = String(a[b + 1]);
  const hook =
    format === "Reels"
      ? a[6]
      : [a[4], a[6], title][Math.floor(index / angles.length) % 3];
  const cta = actions[(idea + Math.floor(index / angles.length)) % 3];
  const caption =
    [a[4], p.name + " em desenho sem escala.", a[6]][b] + " " + cta + ".";
  return {
    id,
    version,
    day,
    brand,
    product: p,
    idea,
    title,
    hook,
    caption,
    cta,
    channel,
    format,
    goal,
    approach,
    metric,
    budget: budgets[index % 5],
    audience: concepts[brand].audience,
    asset: id + "-PIX",
    script: id + "-VIS",
    status: "Rascunho",
    risk: strategies[brand][3],
    pending: p.note,
    disclosure,
    credit,
    evidence: false as const,
    synthetic: true as const,
    canPublish: false as const,
  };
}
export type Campaign = ReturnType<typeof campaign>;
export const calendar = letters.flatMap((b) =>
  Array.from({ length: 30 }, (_, i) => campaign(b, i)),
);
export function scenes(x: Campaign) {
  const a = angles[x.idea],
    length = a[7],
    times = [
      0,
      Math.min(4, Math.floor(length / 4)),
      Math.floor(length * 0.53),
      Math.floor(length * 0.82),
      length,
    ];
  const shot = [
    "Plano fechado",
    "Vista superior",
    "Plano de detalhe",
    "Plano aberto",
  ];
  const direction = [
    a[4],
    a[5],
    "Isolar o contorno. Manter o selo DEMO visível.",
    "Voltar ao desenho inteiro. Sustentar a chamada.",
  ];
  const words = [x.title, x.product.name, a[6], x.cta];
  const middle = [
    "Um desenho se encaixa no outro, como páginas de um caderno.",
    "A linha cruza a mala e muda de direção.",
    "O tom de fundo agora aparece no contorno.",
    "A curva desenha um caminho em torno do estojo.",
    "A mesa é a moldura, o estojo ocupa o centro.",
    "A sombra dá lugar ao desenho de um estojo.",
    "De lado, o círculo ganha um cabo.",
    "No canto da sala, uma almofada e um rolo desenhado.",
    "O mesmo traço se repete em tamanhos diferentes.",
  ];
  const voice = [x.hook, middle[x.idea], x.hook === a[6] ? a[4] : a[6], x.cta];
  return shot.map((frame, i) => ({
    start: times[i],
    end: times[i + 1],
    frame,
    direction: direction[i],
    text: words[i],
    voice: voice[i],
    cut: ["Corte seco", "Deslize lateral", "Fusão curta", "Saída em silêncio"][
      i
    ],
    view: [1, 0, 2, 0][i],
  }));
}
export function experiment(x: Campaign) {
  return {
    variable: "Título de abertura",
    a: x.title,
    b: angles[x.idea][6],
    hypothesis:
      "A pergunta sobre a cena pode alterar a resposta ao primeiro quadro.",
    constant: "Mesma arte, canal, audiência, período, CTA e verba fictícia.",
    metric: x.metric,
    rule: "Plano hipotético de 7 dias com divisão aleatória igual. Exigir 1.000 exposições elegíveis por braço e intervalo de 95% da diferença de taxas sem cruzar zero. Caso contrário, inconclusivo.",
    result: null,
    winner: null,
  };
}
export const decisions = [
  "Solicitar alteração",
  "Rejeitar rascunho",
  "Aprovar rascunho",
];
export const reasons = [
  "Clareza da mensagem",
  "Tom de marca",
  "Conformidade",
  "Legibilidade",
  "Coerência entre canais",
];
export const notes = [
  "Rever gancho",
  "Rever contraste",
  "Rever enquadramento",
  "Conferir fontes",
  "Manter esta versão",
];
