import type { Row } from "../core.ts";
import { c4Sku } from "../cj-variant.ts";
import { sources } from "../sources/registry.ts";
import { reconciled } from "./finance.ts";

type Class = "Observação" | "Hipótese declarada" | "Projeção" | "Ausência";
export function assess(rows: Row[], candidate: Row, now: number) {
  const current = (r: Row) =>
    r.status === "Revisada" && r.observed <= now && r.expires > now;
  const valid = current(candidate);
  const find = (kind: keyof typeof sources, parent: Row | undefined) =>
    !parent
      ? undefined
      : rows.find(
          (r) =>
            r.kind === kind &&
            r.topic === candidate.topic &&
            r.parent === parent.id &&
            current(r) &&
            r.currency === sources[kind].currency &&
            r.scope === sources[kind].scope &&
            r.expires <= parent.expires,
        );
  const variant =
    valid && candidate.topic === "cabos"
      ? find("variant", candidate)
      : undefined;
  const stock = find("stock", variant);
  const positive = stock?.body.warehouses.some((w: Row) => w.units > 0);
  const freight = positive ? find("freight", variant) : undefined;
  const fx = valid
    ? rows.find(
        (r) =>
          r.kind === "fx" &&
          r.topic === "BR" &&
          current(r) &&
          r.currency === "BRL",
      )
    : undefined;
  const operator = valid ? find("operator", candidate) : undefined;
  const checks: Row[] = [];
  function add(
    key: string,
    title: string,
    risk: string,
    next: string,
    source?: Row,
    type: Class = "Observação",
    met = false,
  ) {
    checks.push({
      key,
      title,
      risk,
      next,
      met,
      type: source ? type : "Ausência",
      evidence: source
        ? {
            id: source.id,
            origin: source.origin,
            observed: source.observed,
            expires: source.expires,
            scope: source.scope,
            unit: source.unit,
          }
        : null,
    });
  }
  add(
    "source",
    "Indicação e data",
    valid ? "Tema registrado pelo titular." : "Indicação sem revisão vigente.",
    "Conferir ou atualizar o registro no Radar.",
    valid ? candidate : undefined,
    "Hipótese declarada",
    valid,
  );
  add(
    "identity",
    "Identidade da variante",
    variant
      ? "SKU de plataforma sem equivalência comprovada."
      : "Sem vínculo vigente de variante.",
    "Validar SKU, versão e correspondência física com amostra documentada.",
    variant,
  );
  add(
    "stock",
    "Estoque",
    stock
      ? positive
        ? "Total declarado em área CN, sem reserva."
        : "Zero informado nas áreas CN retornadas."
      : "Sem estoque vigente da variante.",
    "Confirmar saldo disponível no depósito que atende o destino.",
    stock,
  );
  add(
    "service",
    "Frete e serviço",
    freight
      ? "Estimativa por país, sem CEP ou depósito confirmado."
      : "Sem cotação aplicável à entrega.",
    "Obter tarifa, serviço, prazo e origem para a mesma variante e destino.",
    freight,
    "Projeção",
  );
  add(
    "demand",
    "Demanda mensurável",
    "Nenhuma série auditada de vendas do item.",
    "Vincular unidades e janela de uma fonte autorizada no Brasil.",
  );
  add(
    "retail",
    "Preço comparável",
    operator
      ? "Indicação manual sem confirmação independente."
      : "Sem oferta independente comparável.",
    "Conferir variante, canal, condição, frete e data do preço em BRL.",
    operator,
    "Hipótese declarada",
  );
  add(
    "goods",
    "Aquisição",
    variant
      ? "Preço de listagem em USD, sem custo confirmado."
      : "Custo de compra desconhecido.",
    "Obter documento do fornecedor com quantidade, moeda e validade.",
    variant,
  );
  add(
    "fx",
    "Câmbio",
    fx
      ? "Indicador oficial, sem spread de liquidação."
      : "Sem boletim vigente.",
    "Para importação, conciliar conversão efetiva e encargos.",
    fx,
  );
  add(
    "duties",
    "Tributos",
    "Classificação e regime fiscal pendentes.",
    "Validar enquadramento e incidência com responsável fiscal.",
  );
  add(
    "fees",
    "Taxas e operação",
    "Taxas e processamento sem conciliação.",
    "Conferir tarifas do canal, pagamento, embalagem e operação.",
  );
  add(
    "returns",
    "Devoluções",
    "Custo reverso desconhecido.",
    "Conciliar retornos, perdas e reembolsos sem dupla contagem.",
  );
  add(
    "rights",
    "Direitos e segurança",
    "Sem comprovação de origem, direitos ou conformidade.",
    "Revisar licenças, segurança, restrições e documentação aplicável.",
  );
  add(
    "revenue",
    "Receita e margem",
    "Sem receita e custos liquidados compatíveis.",
    "Conciliar receita após descontos e custos na mesma janela BRL.",
  );
  add(
    "cac",
    "Aquisição de clientes",
    "Sem atribuição auditada.",
    "Conciliar gasto e novos clientes atribuídos ao SKU no período.",
  );
  // No source in 0011 provides a settled cohort. This boundary cannot be filled by request data.
  const financial = reconciled([], variant ? c4Sku : "", now);
  const deps = [candidate, variant, stock, freight, fx, operator].filter(
    (x): x is Row => !!x,
  );
  const dependencies = deps.map((r) => [
    r.kind,
    r.id,
    r.version,
    r.status,
    r.expires,
  ]);
  const until = Math.min(...deps.map((r) => r.expires));
  return {
    checks,
    dependencies,
    until,
    valid,
    financial,
    eligible: valid && !!financial && checks.every((x) => x.met),
  };
}
