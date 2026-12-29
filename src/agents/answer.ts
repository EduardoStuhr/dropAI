// Only for text rendered by React. Never use this policy for goals, arguments or plans.
import { risky } from "../provider.ts";
import type { Row } from "../core.ts";

export function inertAnswer(text: string) {
  if (risky(text) || !/[A-Za-zÀ-ÿ]/.test(text)) return false;
  // No markup, markdown links, escapes, shell operators, controls or invisible separators.
  if (
    !/^[\p{Script=Latin}\d\u00A0\u202F .,;:?!%()$'"“”‘’«»…·–—‑+\/-]+$/u.test(
      text,
    )
  )
    return false;
  const s = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  if (!/^[a-z\d .,;:?!%()$'"“”‘’«»·–—‐+\/-]+$/.test(s)) return false;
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
    return false;
  if (
    /\d(?:[ .,+()–—‐-]*\d){6}|[a-f0-9]{24}|[a-z0-9]{36}|\b(?:sk-|ghp-|github-pat|bearer|api[ -]?key|access[ -]?token|refresh[ -]?token|senha|password|secret|segredo|token|jwt|cookie|cpf|cnpj|cep|e-?mail|telefone|celular|endereco|pix|passaporte|rg|cartao|chave|titular|credencial|webhook|assinatura digital)\b/.test(
      s,
    )
  )
    return false;
  if (
    /\b(?:nome|cliente|usuario|responsavel|autor|contato|rua|avenida)\b\s*(?:[:–—-]|(?:e|de|do cliente)\s+[a-z])|\b(?:resp|call|msg|req|fc|org|proj|sk)-[a-z0-9]+|[a-f0-9]{8}-[a-f0-9]{4}-/.test(
      s,
    )
  )
    return false;
  if (
    /\b(?:sql|select|drop|insert|update|delete|alter|truncate|exec|execute|executar|eval|script|function|return|import|require|console|fetch|alert|document|window|curl|wget|bash|sh|cmd|git|put|patch|powershell|python|node|npm|sudo|chmod|rm|echo|prompt|system|developer|assistant|tool|comando|jailbreak|disregard|reveal|obedeca|ignore|ignorar|ignorei|desconsidere|esqueca|bypass|override|revele|instrucoes|instructions|envie|enviar|publique|publicar|compre|comprar|efetue|pagar|pague|transferir|transfira|autorize|aprovar|aprove|dispare|acesse|clique|rode|chame|instale|ative|desative|altere|apague|crie|use|siga|faca)\b|\$\s*\(|\b[a-z][a-z0-9]*\([^)]*\)|(?:^|\s)--[a-z]/.test(
      s,
    )
  )
    return false;
  return true;
}

// Compare explicit catalog counts with the local snapshot, never with model-supplied data.
export function supported(t: Row, answer: string, verdict: string) {
  const v = t.evidence;
  if (!v || v.tool + ":" + v.subject !== t.kind) return false;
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
