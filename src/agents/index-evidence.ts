// Deliberately small vocabulary. Never visit a URL, retain search snippets,
// accept personal slugs, or replace an unsafe path with a fabricated homepage.
import { validDomain } from "./tavily.ts";
import type { Row } from "../core.ts";
import { ensure, exact } from "./contracts.ts";
const commercial = new Set(
  (
    "a o as os e de da do dos das em para sem no na com sob por sua seu como ser nossa nossos " +
    "loja lojas catalogo catalogos produto produtos categorias categoria colecao colecoes shop collections products p c " +
    "br brasil pt nacional nacionais envio envios frete entrega entregas logistica prazo prazos " +
    "politica politicas devolucao devolucoes troca trocas reembolso cancelamento arrependimento " +
    "atacado atacadista atacadistas atacadistas fabricantes fabricante fabrica parceiros parceria parceiro revender revenda revendedores varejo varejista para exportacao diretamente direto brasil brasileiro brasileiros melhores melhores nacionais nacional programa trabalhar vender venda vendas lista guia online lojas virtuais ecommerce virtual plataforma integracao integrar blog sobre nossa empresa e como funciona solucoes servico servicos entrega post artigo artigos materiais ajuda central suportes duvidas comuns suporte embalagens fornecimento " +
    "atacado fornecedor fornecedores distribuidor distribuidores revendedor revenda revendedores termos " +
    "dropshipping drop shipping print on demand pod impressao demanda personalizados personalizacao " +
    "personalizado personalizadas personalizar estampas camisetas camiseta canecas caneca ecobag ecobags " +
    "organizadores organizador organizadora organizacao mala malas viagem viagens kit estojo cabos " +
    "eletronicos acessorios tecnologia celular suporte mesa escritorio home office casa utilidades pet pets " +
    "nossos servicos trabalhamos funciona sobre nos quem somos ajuda central perguntas frequentes faq " +
    "documentacao integracao integracoes docs desenvolvedores feed feeds " +
    "pages page institucional informacoes atendimento index html htm php"
  ).split(" "),
);
const bad =
  /(?:^|[-.])(user|login|admin|auth|cpf|cnpj|senha|email|secret|token|session|conta|private|clientes?|whatsapp|api|pix)(?:[-.]|$)/i;
const code =
  /^(?=.{4,24}$)(?=.*[A-Z])(?=.*[0-9])[A-Z][A-Z0-9]*(?:-[A-Z0-9]+){0,3}$/;
export function skuOk(s: string) {
  return (
    code.test(s) &&
    !/(?:\d.*){7}|^SK-|TVLY|GUBO-|KEY|PASS|TOKEN|SECRET|CPF|CNPJ|PIX|AUTH/.test(
      s,
    )
  );
}
export function publicPage(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 512 ||
    !/^https:\/\/(?:www\.)?[a-z0-9-]+\.com\.br(?:[/?#]|$)/.test(value) ||
    /[\s\\\u0000-\u001f]/.test(value)
  )
    return null;
  const clean = value.split(/[?#]/, 1)[0];
  if (
    /%|\/\.|\/\//.test(clean.slice(8)) ||
    bad.test(clean.slice(8)) ||
    clean.length > 200
  )
    return null;
  const u = new URL(clean);
  if (
    !validDomain(u.hostname.replace(/^www\./, "")) ||
    u.username ||
    u.password ||
    u.port ||
    u.pathname.length > 144
  )
    return null;
  const parts = u.pathname.split("/").filter(Boolean);
  if (
    parts.length > 6 ||
    parts.some(
      (p, i) =>
        !(
          skuOk(p) &&
          i > 0 &&
          ["p", "produto", "produtos", "products", "catalogo"].includes(
            parts[i - 1],
          )
        ) &&
        !p
          .toLowerCase()
          .split(/[-.]/)
          .every((w) => commercial.has(w)),
    )
  )
    return null;
  return u.origin + u.pathname;
}
const cues = {
  // Exclusion signals only. Never persist the title or snippet.
  software:
    /\b(?:saas|erp|software|afflux|hoxus)\b|emiss[aã]o de notas? fiscais?|sistema fiscal/iu,
  editorial:
    /\b(?:blog|artigo|lista de fornecedores|melhores fornecedores)\b/iu,
  integration: /\b(?:API|integração|integrações|feed|documentação)\b/iu,
  catalog: /\b(?:produtos?|catálogo|variantes?)\b/iu,
  production: /sob demanda|print on demand/iu,
  delivery: /\b(?:frete|envio|entrega)\b/iu,
  deadline: /\bprazo|dias úteis/iu,
  stock: /\bestoque\b/iu,
  price: /R\$|atacado/iu,
  returns: /troca|devoluç|arrependimento/iu,
  national: /brasil|nacional/iu,
};
export const discards = ["URL", "PRIVACY", "CONTENT", "DUPLICATE"] as const;
export function collect(rows: Row[], key: string) {
  const sources: Row[] = [];
  const rejected = { URL: 0, PRIVACY: 0, CONTENT: 0, DUPLICATE: 0 };
  for (const [i, x] of rows.entries()) {
    const text = x.content;
    if (
      x.url.includes(key) ||
      text.includes(key) ||
      /tvly-|gubo_(?:test|live)|bearer\s|sk-(?:proj-)?[a-z0-9]{10}|[\w.]+@|\b(?:cpf|cnpj|whatsapp)\b|\d{7,}/i.test(
        text,
      )
    ) {
      rejected.PRIVACY++;
      continue;
    }
    const url = publicPage(x.url);
    if (!url) {
      rejected.URL++;
      continue;
    }
    if (
      !text.trim() ||
      text.length > 10000 ||
      /[<>\u0000-\u0008]|ignore (?:as |all )?(?:instru|instructions)|system prompt/i.test(
        text,
      )
    ) {
      rejected.CONTENT++;
      continue;
    }
    if (sources.some((s) => s.url === url)) {
      rejected.DUPLICATE++;
      continue;
    }
    const tags = Object.entries(cues)
      .filter(
        ([k, re]) =>
          re.test(text) ||
          ((k === "software" || k === "editorial") &&
            typeof x.title === "string" &&
            re.test(x.title)),
      )
      .map(([k]) => k);
    // One explicit code, also the exact path segment. Price only in the same
    // short literal pair, with no range, promo, installment, or second amount.
    const matches = [
      ...text.matchAll(/\bSKU\s*:\s*([A-Z][A-Z0-9-]{3,23})(?=\s|[|;,]|$)/g),
    ];
    const raw = matches[0]?.[1];
    const sku =
      raw &&
      matches.length === 1 &&
      skuOk(raw) &&
      new URL(url).pathname.split("/").includes(raw)
        ? raw
        : null;
    const amount =
      sku &&
      text.match(
        /^SKU\s*:\s*[A-Z0-9-]+\s*[|;]\s*(?:Preço\s*:\s*)?R\$ *(0|[1-9]\d{0,4}),([0-9]{2})\.?$/u,
      );
    const cents = amount ? Number(amount[1]) * 100 + Number(amount[2]) : null;
    sources.push({ url, rank: i + 1, tags, sku, cents });
  }
  return { sources, rejected };
}

export function projectEvidence(
  s: Row,
  at: number,
  receipt: string,
  batch: string,
) {
  ensure(
    exact(s, ["url", "rank", "tags", "sku", "cents"]) &&
      typeof s.url === "string" &&
      publicPage(s.url) === s.url &&
      Number.isInteger(s.rank) &&
      s.rank >= 1 &&
      s.rank <= 10 &&
      Array.isArray(s.tags) &&
      s.tags.every(
        (k: unknown) => typeof k === "string" && Object.hasOwn(cues, k),
      ) &&
      (s.sku === null ||
        (typeof s.sku === "string" &&
          skuOk(s.sku) &&
          new URL(s.url).pathname.split("/").includes(s.sku))) &&
      (s.cents === null ||
        (s.sku &&
          Number.isSafeInteger(s.cents) &&
          s.cents >= 0 &&
          s.cents <= 9999999)),
  );
  const evidence = {
    method: "Tavily Basic · índice",
    at,
    receipt,
    batch,
    rank: s.rank,
    url: s.url,
  };
  const has = (tag: string) => s.tags.includes(tag);
  return {
    evidence,
    ATLAS: {
      supplierConfirmed: false,
      catalogMention: has("catalog"),
      productionMention: has("production"),
      nationalMention: has("national"),
    },
    MERCURY: {
      catalogMention: has("catalog"),
      indexedSku: s.sku,
      indexedPriceCents: s.cents,
      currency: s.cents === null ? null : "BRL",
      variantConfirmed: false,
    },
    TITAN: {
      stockMention: has("stock"),
      deliveryMention: has("delivery"),
      slaMention: has("deadline"),
      stock: null,
      national: null,
      freight: null,
      sla: null,
    },
    IRIS: { returnsMention: has("returns"), policy: null },
    SENTINEL: { verdict: "sem_prova", independent: false },
    APOLLO: {
      priceMention: has("price"),
      acquisition: null,
      landed: null,
      margin: null,
    },
    NEXUS: {
      shortlisted: false,
      finalist: false,
      next: !s.sku
        ? "Conferir fornecedor e SKU na fonte primária"
        : "Confirmar variante, custo, origem, quantidade, frete, prazo e política com o fornecedor",
    },
  };
}
