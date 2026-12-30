// Private sandbox. The five public postcodes can only enter the quotation path.
// The request body for a test order is built separately and takes no address.
import type { Row } from "../core.ts";
import { check } from "../sources/readers.ts";

export const regions = {
  N: "69080-900",
  NE: "50670-901",
  CO: "70067-900",
  SE: "01310-100",
  S: "80060-000",
} as const;
export const sku = "DROPAI-ECO-ESS01-ALG-ÚNICO";
export const reference = "DROPAI-QA-GUBO-ONE-V1";
const scenario = "00000-400"; // official delayed test, never a regional quote
const items = () => [{ sku, quantidade: 1 }];
const delivery = () => ({ preferencia: "mais_barata" });
export function freight(region: keyof typeof regions) {
  check(Object.hasOwn(regions, region));
  return { cep: regions[region], itens: items(), entrega: delivery() };
}
export function syntheticOrder(marker: string) {
  return {
    referencia: reference,
    metadados: { ensaio: marker },
    itens: items(),
    entrega: delivery(),
    destinatario: {
      nome: "TESTE SEM ENVIO",
      // Public example from the Gubo API reference. No customer, phone or email.
      documento: "12345678909",
      endereco: {
        cep: scenario,
        logradouro: "Via Ficticia de Teste",
        numero: "S/N",
        bairro: "Teste",
        cidade: "Cidade Ficticia",
        uf: "SP",
      },
    },
  };
}
const cents = (n: unknown) =>
  typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= 100000000;
const days = (n: unknown) =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 365;
const service = (s: unknown) =>
  typeof s === "string" &&
  /^[a-z][a-z0-9-]{0,39}$/.test(s) &&
  !/[0-9]{5}|sk-|gubo-live|gubo-test-.*[0-9]/.test(s);
const sameCEP = (x: unknown, y: string) =>
  typeof x === "string" && (x === y || x === y.replace("-", ""));
// Only quotes have two wire formats. Never use the display name as identity.
const quoteColor = (color: unknown) =>
  color === "ALG" ||
  (typeof color === "object" &&
    color !== null &&
    !Array.isArray(color) &&
    Object.hasOwn(color, "codigo") &&
    (color as Row).codigo === "ALG");
export function item(v: Row, alias: string, order: boolean) {
  check(Array.isArray(v.itens) && v.itens.length === 1);
  const i = v.itens[0];
  check(
    i?.produto === "DROPAI-ECO-ESS01" &&
      (order ? i.cor?.codigo === "ALG" : quoteColor(i.cor)) &&
      i.tamanho === "ÚNICO" &&
      i.quantidade === 1 &&
      [sku, alias].includes(i.sku),
  );
  return i;
}
export function quoteView(
  q: Row,
  region: keyof typeof regions,
  alias: string,
  now: number,
) {
  item(q, alias, false);
  const expires = Date.parse(q.valida_ate);
  check(
    q.objeto === "cotacao_frete" &&
      q.situacao === "pronta" &&
      q.simulada === false &&
      q.erro === null &&
      q.sem_escolha === null &&
      sameCEP(q.cep, regions[region]) &&
      q.entrega?.preferencia === "mais_barata" &&
      typeof q.valida_ate === "string" &&
      expires > now &&
      expires <= now + 31 * 60000 &&
      Array.isArray(q.opcoes) &&
      q.opcoes.length > 0 &&
      q.opcoes.length <= 32,
  );
  const choice = q.escolha,
    seen = new Set<string>();
  for (const o of q.opcoes) {
    check(
      service(o.servico) &&
        !o.servico.startsWith("gubo-teste") &&
        !seen.has(o.servico) &&
        cents(o.preco_centavos) &&
        days(o.prazo_total_dias_uteis) &&
        days(o.prazo_transporte_dias_uteis) &&
        days(o.prazo_producao_dias_uteis) &&
        o.prazo_total_dias_uteis ===
          o.prazo_transporte_dias_uteis + o.prazo_producao_dias_uteis,
    );
    seen.add(o.servico);
  }
  const hit = q.opcoes.find((o: Row) => o.servico === choice?.servico);
  check(
    hit &&
      choice.regra === "mais_barata" &&
      choice.preco_centavos === hit.preco_centavos &&
      q.opcoes.every(
        (o: Row) =>
          o.preco_centavos > hit.preco_centavos ||
          (o.preco_centavos === hit.preco_centavos &&
            o.prazo_total_dias_uteis >= hit.prazo_total_dias_uteis),
      ),
  );
  // Unknown service codes never travel to the UI or the audit trail.
  const known = [
    "correios",
    "correios-sedex",
    "jadlog",
    "jet",
    "loggi",
    "pax",
    "gfl",
    "imile",
  ];
  return {
    at: now,
    expires,
    service: known.includes(hit.servico) ? hit.servico : "outro",
    cents: hit.preco_centavos,
    days: hit.prazo_total_dias_uteis,
    productionDays: hit.prazo_producao_dias_uteis,
    transitDays: hit.prazo_transporte_dias_uteis,
  };
}

export const states = [
  "recebido",
  "aguardando_pagamento",
  "confirmado",
  "em_producao",
  "enviado",
  "entregue",
];
export const orderId = (x: unknown) =>
  typeof x === "string" && /^ped_[a-zA-Z0-9]{8,48}$/.test(x);
export function readOrder(v: Row, s: Row, alias: string) {
  const previous = s.order,
    pos = states.indexOf(v.situacao);
  check(
    v.objeto === "pedido" &&
      v.modo === "teste" &&
      v.referencia === reference &&
      typeof s.marker === "string" &&
      v.metadados?.ensaio === s.marker &&
      orderId(v.id) &&
      (!previous || v.id === previous.id) &&
      Number.isSafeInteger(v.versao) &&
      v.versao >= 1 &&
      Array.isArray(v.pendencias) &&
      !v.pendencias.length &&
      v.motivo_recusa === null &&
      pos >= 0 &&
      sameCEP(v.destinatario?.endereco?.cep, scenario) &&
      v.destinatario.endereco.uf === "SP",
  );
  check(
    !previous ||
      (pos >= states.indexOf(previous.state) && v.versao >= previous.version),
  );
  check(pos < 2 || s.paymentAttempt);
  // 'recebido' may precede item resolution. It cannot enable payment.
  if (pos === 0) {
    check(
      !v.envio &&
        v.valores === null &&
        v.frete === null &&
        (!v.pagamento || v.pagamento.situacao === "pendente"),
    );
    return {
      id: v.id,
      state: v.situacao,
      version: v.versao,
      total: null,
      tracking: false,
    };
  }
  const i = item(v, alias, true),
    a = v.valores;
  check(
    cents(s.price) &&
      i.preco_unitario_centavos === s.price &&
      i.subtotal_centavos === s.price &&
      a?.itens_centavos === s.price &&
      a.desconto_centavos === 0 &&
      cents(a.frete_centavos) &&
      a.total_centavos === s.price + a.frete_centavos &&
      cents(a.total_centavos) &&
      v.frete?.simulado === true &&
      v.frete.regra === "mais_barata" &&
      v.pagamento?.forma === "saldo" &&
      v.pagamento.motivo_recusa === null &&
      (pos === 1
        ? v.pagamento.situacao === "pendente" && v.pagamento.pago_em === null
        : v.pagamento.situacao === "pago" &&
          typeof v.pagamento.pago_em === "string" &&
          Number.isFinite(Date.parse(v.pagamento.pago_em))),
  );
  check(previous?.total == null || previous.total === a.total_centavos);
  check(
    !previous || previous.state === v.situacao || v.versao > previous.version,
  );
  check(
    pos < 4
      ? v.envio === null
      : typeof v.envio?.rastreio === "string" &&
          /^TESTE[0-9]{9}$/.test(v.envio.rastreio),
  );
  return {
    id: v.id,
    version: v.versao,
    state: v.situacao,
    total: a.total_centavos,
    tracking: pos >= 4,
  };
}
