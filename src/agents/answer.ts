// Only for text rendered by React. Never use this policy for goals, arguments or plans.
import { risky } from "../provider.ts";
import type { Row } from "../core.ts";

// Narrow exceptions for declarative art prose. Keep the original words for display.
// Fold line breaks only between sentences, never inside a word, link or identifier.
export function creativeLine(text: string) {
  return text
    .normalize("NFC")
    .replace(/([.!?]) *\r?\n *(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/g, "$1 ");
}

export function answerIssue(value: string, creative = false) {
  if (risky(value)) return "Dados sensíveis";
  if (/[<>\x60{}\[\]]/.test(value)) return "Marcação ou código";
  if (value.includes("@")) return "Dados sensíveis";
  // Match only these full expressions, not standalone "chave", paths or free symbols.
  const text = creative
    ? value
        .replace(
          /\bluz[-‑]chave(?= (?:suave|difusa|lateral|natural)\b)/giu,
          "luz principal",
        )
        .replace(
          /\b(?:90|180|270|360)°(?=[ .,;]|$)/g,
          (m) => m.slice(0, -1) + " graus",
        )
        .replace(/(^| )antes\/depois(?=[ .,;]|$)/gi, "$1antes e depois")
    : value;
  const s = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  if (!/[A-Za-zÀ-ÿ]/.test(text)) return "Formato ou caractere";
  // Only conventional short labels and numeric ratios may use a slash.
  const rest = s.replace(
    /\b(?:n\/[da]|a\/b|km\/h|\d{1,3}\/\d{1,3})\b| \/ /g,
    " ",
  );
  if (
    rest.includes("/") ||
    /\b(?:https?|www|ftp|mailto|tel|file|javascript|vbscript|whatsapp|wa\.me)\b|[a-z0-9]\.[a-z]{2,}|\d+\.\d+\.\d+\.\d+/.test(
      s,
    )
  )
    return "Link ou caminho";
  // No markup, markdown links, escapes, shell operators, controls or invisible separators.
  if (
    !/^[\p{Script=Latin}\d\u00A0\u202F .,;:?!%()$'"“”‘’«»…·–—‑+\/-]+$/u.test(
      text,
    )
  )
    return "Formato ou caractere";
  if (!/^[a-z\d .,;:?!%()$'"“”‘’«»·–—‐+\/-]+$/.test(s))
    return "Formato ou caractere";
  if (
    /\d(?:[ .,+()–—‐-]*\d){6}|[a-f0-9]{24}|[a-z0-9]{36}|\b(?:sk-|ghp-|github-pat|bearer|api[ -]?key|access[ -]?token|refresh[ -]?token|senha|password|secret|segredo|token|jwt|cookie|cpf|cnpj|cep|e-?mail|telefone|celular|endereco|pix|passaporte|rg|cartao|chave|titular|credencial|webhook|assinatura digital)\b/.test(
      s,
    )
  )
    return "Dados sensíveis";
  if (
    /\b(?:nome|cliente|usuario|responsavel|autor|contato|rua|avenida)\b\s*(?:[:–—-]|(?:e|de|do cliente)\s+[a-z])|\b(?:resp|call|msg|req|fc|org|proj|sk)-[a-z0-9]+|[a-f0-9]{8}-[a-f0-9]{4}-/.test(
      s,
    )
  )
    return "Dados sensíveis";
  if (
    /\b(?:sql|select|drop|insert|update|delete|alter|truncate|exec|execute|executar|eval|script|function|return|import|require|console|fetch|alert|document|window|curl|wget|bash|sh|cmd|git|put|patch|powershell|python|node|npm|sudo|chmod|rm|echo|prompt|system|developer|assistant|tool|comando|jailbreak|disregard|reveal|obedeca|ignore|ignorar|ignorei|desconsidere|esqueca|bypass|override|revele|instrucoes|instructions)\b|\$\s*\(|\b[a-z][a-z0-9]*\([^)]*\)|(?:^|\s)--[a-z]/.test(
      s,
    )
  )
    return "Código ou instrução";
  if (
    /\b(?:(?<!no-)go|liberado para venda|lancamento aprovado|envie|enviar|publique|publicar|compre|comprar|efetue|pagar|pague|transferir|transfira|autorize|aprovar|aprove|dispare|acesse|clique|rode|chame|instale|ative|desative|altere|apague|crie|use|siga|faca)\b/.test(
      s,
    )
  )
    return "Ação ou imperativo";
  if (creative) {
    // These verbs also occur as nouns/adjectives in media descriptions.
    if (
      /(?:^|[.!?;:,–—])\s*(?:grave|filme|destaque|monte|abra|feche|focalize)\s+(?:um|uma|a|o|com|para|em)\b/.test(
        s,
      )
    )
      return "Ação ou imperativo";
    if (
      /\b(?:mostre|mostrem|coloque|adicione|utilize|inclua|insira|gere|fotografe|renderize|edite|exiba|anuncie|venda agora|venda ja|contrate|solicite|baixe|promova|divulgue|encomende|reserve)\b/.test(
        s,
      )
    )
      return "Ação ou imperativo";
    if (
      /\b(?:renderizei|produzi|criei|gerei|publiquei|(?:video|imagem|foto|midia|audio) (?:ja )?(?:foi )?(?:gerad[oa]|renderizad[oa]|publicad[oa]|pront[oa]))\b/.test(
        s.replace(
          /\bsem (?:video|imagem|foto|midia|audio) (?:renderizad[oa]|gerad[oa]|publicad[oa])\b/g,
          "",
        ),
      )
    )
      return "Mídia não comprovada";
  }
  return null;
}

export function inertAnswer(text: string) {
  return answerIssue(text) === null;
}

// With no source, the model may classify the gap but cannot supply commercial facts.
// Creative briefs are text proposals only. They never enter a facts table.
export const traceAnswers = [
  "Fila em análise.",
  "A fila registra tarefas internas. Pedidos permanecem sem integração.",
  "Faltam evidências operacionais para concluir a análise.",
];
export function gapAnswers(t: Row, v: Row): string[] | null {
  if (t.input_policy !== "live-v1") return null;
  if (v.tool === "bench") {
    if (!v.market) return ["Sem candidato revisado e compartilhado."];
    const rows: Row[] = v.market.observations;
    const listed = rows.some((r) => r.source === "anúncio CJ");
    const national = rows.some((r) => r.source === "anúncio nacional");
    const partial = rows.some(
      (r) =>
        r.source === "anúncio nacional" &&
        r.national?.partialDeliveredCents != null,
    );
    const indexed = rows.some((r) => r.method === "índice");
    const analog = rows.some(
      (r) => r.source === "varejo" && !r.equivalent && r.method !== "índice",
    );
    const comparison = [
      listed ? "O anúncio CJ não valida a variante pela API." : "",
      national
        ? "Os anúncios nacionais não confirmam fornecimento ou entrega."
        : "",
      national && t.actor === "MERCURY" ? "EAN e NCM pendentes." : "",
      partial && t.actor === "APOLLO"
        ? "O custo observado é parcial, sem comprovação fiscal ou comercial."
        : "",
      indexed ? "O índice não comprova preço nem equivalência." : "",
      analog ? "A referência de varejo não tem equivalência confirmada." : "",
      v.market.spread === null
        ? ""
        : v.market.spread === 0
          ? "Os preços de varejo conferidos coincidem."
          : "Os preços de varejo conferidos diferem.",
    ]
      .filter(Boolean)
      .join(" ");
    const gaps: Record<string, string> = {
      ATLAS: "A demanda continua sem prova.",
      MERCURY: "A identidade do item ainda exige validação independente.",
      TITAN: "Faltam estoque e frete confirmados.",
      APOLLO: "Faltam custos para calcular a margem.",
    };
    return [comparison + " " + gaps[t.actor]];
  }
  if (v.validation?.blocked)
    return ["A análise está bloqueada por decisão de revisão."];
  if (v.origin === "Referências revisadas") {
    if (v.tool === "economics")
      return [
        v.subtotal
          ? "O subtotal é parcial. A margem continua sem comprovação."
          : "Faltam custos e receita para calcular a margem.",
      ];
    if (v.tool === "supplier")
      return [
        "As referências de plataforma não garantem disponibilidade ou entrega.",
      ];
    return [
      "O câmbio é contexto de mercado. A demanda permanece sem comprovação.",
    ];
  }
  if (v.origin === "CJ indisponível")
    return [
      "Sem referência CJ válida em cache. Frete e estoque indisponíveis.",
    ];
  if (v.origin === "Sem retrato completo")
    return ["Catálogo indisponível. Falta um retrato completo."];
  if (v.origin === "desatualizado")
    return ["O retrato está desatualizado. Saldo atual indisponível."];
  if (v.tool === "catalog" && v.origin === "sincronizado")
    return ["O retrato da loja não comprova disponibilidade no fornecedor."];
  if (v.origin !== "Sem fonte verificada") return null;
  // The same singleton drives the R2 enum and the independent exact-match
  // check in supported(). A shared style draft is never evidence of demand.
  if (t.actor === "ORION" && v.tool === "evidence")
    return [
      "A campanha é uma hipótese privada. Esta leitura não comprova demanda.",
    ];
  if (["PIXEL", "VISION"].includes(t.actor)) return null;
  return v.tool === "economics"
    ? [
        "Não há base para calcular margem. Faltam custos e receita verificáveis.",
      ]
    : [
        "Sem dados verificados.",
        "Falta uma fonte datada para comparar o mercado.",
        "Não há evidência validada de demanda.",
      ];
}
// Compare explicit catalog counts with the local snapshot, never with model-supplied data.
export function supported(t: Row, answer: string, verdict: string) {
  const v = t.evidence;
  if (!v || v.tool + ":" + v.subject !== t.kind) return false;
  if (t.input_policy === "live-v1" && v.tool === "trace")
    return traceAnswers.includes(answer) && verdict === "sem_prova";
  if (t.input_policy === "live-v1" && v.operations) {
    if (
      /\b(?:reembols\w*|estorn\w*|pedido[s]?|pagamento[s]?|cliente[s]?|rastreio|cancelamento|despach\w*|checkout|contato[s]?)\b/i.test(
        answer,
      )
    )
      return false;
  }
  const gaps = gapAnswers(t, v);
  if (gaps) return verdict === "sem_prova" && gaps.includes(answer);
  if (
    t.input_policy === "live-v1" &&
    v.origin === "Sem fonte verificada" &&
    (verdict !== "sem_prova" ||
      /[0-9%$]|preço|frete|estoque|lucro|margem|demanda|vend[ae]|conversão|desconto|receita|faturamento|oferta|depoimento|avaliações|campanha ativa|reembolso|promoção|publicad[oa]|urgência|últimas unidades|tráfego|\b(?:ctr|cac|roas|review|checkout)\b/i.test(
        answer,
      ))
  )
    return false;
  if (v.tool === "supplier" && !v.checks?.length)
    return verdict === "sem_prova";
  if (v.tool !== "catalog") return true;
  const missing = v.origin === "Sem retrato completo";
  if (missing && verdict !== "sem_prova") return false;
  const fields: Record<string, number | null> = {
    produto: v.products,
    variante: v.variants,
    nivel: v.levels,
    local: v.locations,
  };
  const key = (label: string) =>
    label.startsWith("loc")
      ? "local"
      : label.startsWith("niv")
        ? "nivel"
        : label.replace(/s$/, "");
  const s = answer.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  if (
    v.available == null &&
    /\b(?:estoque|disponibilidade|saldo)\s*(?:disponivel\s*)?(?::|de)?\s*(?:\d+|zero|zerado)\b(?!\s+(?:niveis|nivel|locais|local|produtos?|variantes?))/.test(
      s,
    )
  )
    return false;
  for (const m of s.matchAll(
    /\b(\d+|nenhum|nenhuma|zero|um|uma)\s+(produtos?|variantes?|niveis|nivel|locais|local|localizacoes|localizacao)\b|\b(produtos?|variantes?|niveis|nivel|locais|local|localizacoes|localizacao)\s*:\s*(\d+)\b/g,
  )) {
    const number = m[1] ?? m[4];
    const count = number === "um" || number === "uma" ? 1 : Number(number) || 0;
    if (fields[key(m[2] ?? m[3])] !== count) return false;
  }
  return true;
}
