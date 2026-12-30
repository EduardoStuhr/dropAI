// Single QA rehearsal. No generic order client, arbitrary route, customer input,
// production switch, wallet, advance, webhook, Shopify call or retry worker.
import type { Row } from "../core.ts";
import { live } from "../control.ts";
import { repo } from "../db.ts";
import { check, exact, uuid } from "../sources/readers.ts";
import { body, catalog, type GuboBindings } from "./gubo.ts";
import { manualGuard } from "./read-stage.ts";
import {
  regions,
  sku,
  reference,
  syntheticOrder,
  freight,
  quoteView,
  orderId,
  readOrder,
} from "./gubo-contract.ts";

export type FlowBindings = GuboBindings & {
  GUBO_FLOW_TEST_KEY?: string;
  GUBO_FLOW_ENABLED?: string;
  GUBO_FLOW_SCOPE_CONFIRMED?: string;
  GUBO_FLOW_CREATE_ENABLED?: string;
  GUBO_FLOW_PAY_ENABLED?: string;
  GUBO_FLOW_WEBHOOKS_OFF_CONFIRMED?: string;
  GUBO_FLOW_SHARE_ENABLED?: string;
};
const record = "qa/gubo/flow-v1";
const steps = ["preview", "quote", "create", "pay", "poll"];
const day = (n: number) => new Date(n).toISOString().slice(0, 10);
const profile = (e: FlowBindings) => {
  const key = e.GUBO_FLOW_TEST_KEY;
  const enabled =
    e.AGENT_ENV === "qa" &&
    e.QA_ACCESS_AUTH_ENABLED === "true" &&
    e.GUBO_QA_QUOTE_ENABLED !== "true" &&
    e.GUBO_FLOW_ENABLED === "true" &&
    e.GUBO_FLOW_SCOPE_CONFIRMED === "true" &&
    typeof key === "string" &&
    /^gubo_test_[A-Za-z0-9_-]{16,256}$/.test(key) &&
    key !== e.GUBO_TEST_API_KEY;
  const writes = enabled && e.GUBO_FLOW_WEBHOOKS_OFF_CONFIRMED === "true";
  return {
    enabled,
    create: writes && e.GUBO_FLOW_CREATE_ENABLED === "true",
    pay: writes && e.GUBO_FLOW_PAY_ENABLED === "true",
  };
};
const initial = () => ({
  revision: 0,
  quotes: {},
  log: [],
  next: 0,
  price: null,
});
const load = async (e: FlowBindings): Promise<Row> =>
  (await repo(e).get(record)) ?? initial();
const fresh = (s: Row) =>
  s.price != null &&
  s.previewAt <= Date.now() &&
  s.previewAt > Date.now() - 15 * 60000;
export async function flowStatus(e: FlowBindings) {
  const s = await load(e);
  return {
    ...profile(e),
    revision: s.revision,
    sku,
    price: s.price,
    previewAt: s.previewAt ?? null,
    fresh: fresh(s),
    quotes: s.quotes,
    next: s.next,
    log: s.log,
    creationAttempted: !!s.creationAttempt,
    paymentAttempt: !!s.paymentAttempt,
    order: s.order
      ? {
          state: s.order.state,
          tracking: s.order.tracking,
          total: s.order.total,
          at: s.checked,
        }
      : null,
    commercialEvidence: false,
    production: false,
    automatic: false,
  };
}

const reply = (r: Row, status = 200) =>
  Response.json(r, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const failure = (stage: string, status = 409) =>
  reply(
    {
      stage,
      error:
        "Etapa não confirmada. Atualize o painel e confira o registro antes de continuar.",
    },
    status,
  );
function scopes(c: Row, key: string, step: string) {
  check(
    c.objeto === "conexao" &&
      c.modo === "teste" &&
      c.situacao === "ativa" &&
      c.pagamento === "aguardar" &&
      typeof c.chave?.prefixo === "string" &&
      /^gubo_test_[a-zA-Z0-9_-]{4,}$/.test(c.chave.prefixo) &&
      key.startsWith(c.chave.prefixo) &&
      (c.chave.expira_em === null ||
        (typeof c.chave.expira_em === "string" &&
          Date.parse(c.chave.expira_em) > Date.now() + 120000)),
  );
  const list = c.chave.escopos;
  const allowed = [
    "catalogo:ler",
    "fretes:cotar",
    "pedidos:ler",
    "pedidos:criar",
    "pedidos:pagar",
  ];
  const required =
    step === "quote"
      ? ["catalogo:ler", "fretes:cotar"]
      : step === "create"
        ? ["catalogo:ler", "pedidos:ler", "pedidos:criar"]
        : step === "pay"
          ? ["pedidos:ler", "pedidos:pagar"]
          : step === "poll"
            ? ["pedidos:ler"]
            : ["catalogo:ler"];
  check(
    Array.isArray(list) &&
      new Set(list).size === list.length &&
      list.every((x) => allowed.includes(x)) &&
      required.every((x) => list.includes(x)),
  );
}
function checkIntent(b: Row, s: Row) {
  exact(b, ["op", "id", "step", "region", "revision", "cents", "confirmation"]);
  check(
    b.op === "guboFlow" &&
      typeof b.id === "string" &&
      uuid.test(b.id) &&
      steps.includes(b.step) &&
      b.confirmation === "GUBO_TEST_" + b.step.toUpperCase() + "_ONCE" &&
      Number.isSafeInteger(b.revision) &&
      s.revision === b.revision,
  );
  check(
    b.step === "quote"
      ? typeof b.region === "string" && Object.hasOwn(regions, b.region)
      : b.region === null,
  );
  if (b.step === "pay")
    check(
      !s.paymentAttempt &&
        s.creationAttempt &&
        s.order?.state === "aguardando_pagamento" &&
        orderId(s.order.id) &&
        Number.isSafeInteger(b.cents) &&
        b.cents > 0 &&
        b.cents === s.order.total,
    );
  else if (b.step === "create")
    check(
      !s.creationAttempt &&
        fresh(s) &&
        Number.isSafeInteger(b.cents) &&
        b.cents > 0 &&
        b.cents === s.price,
    );
  else check(b.cents === null);
  if (b.step === "poll") check(s.creationAttempt);
  if (b.step === "preview" || b.step === "quote") check(!s.creationAttempt);
  if (b.step === "quote") check(fresh(s));
}
export async function guboFlow(
  e: FlowBindings,
  b: Row,
  owner: boolean,
  send: typeof fetch,
) {
  if (!owner || e.AGENT_ENV !== "qa" || e.QA_ACCESS_AUTH_ENABLED !== "true")
    return failure("OWNER", 403);
  const { stmt, get, limit } = repo(e);
  const { guard, failure: blocked } = manualGuard(get, () => {
    const p = profile(e);
    return b.step === "pay"
      ? p.pay
      : b.step === "create"
        ? p.create
        : p.enabled;
  });
  let stage = "INTENT",
    locked = false,
    previous = "";
  let s: Row;
  const control = async () => {
    try {
      await guard();
    } catch {
      stage = blocked().stage;
      throw Error();
    }
  };
  // Compare the whole previous value, including the private reservation nonce.
  // A stale response cannot overwrite a newer checkpoint or reopen a POST.
  const save = async (active = true) => {
    const next = JSON.stringify(s);
    const result = await stmt(
      `UPDATE records SET value=? WHERE name=? AND value=? ${
        active
          ? "AND " +
            live +
            " AND (SELECT json_extract(value,'$.scheduled')=0 FROM records WHERE name='control')"
          : ""
      }`,
      next,
      record,
      previous,
    ).run();
    check(result.meta.changes === 1);
    previous = next;
  };
  try {
    s = await load(e);
    checkIntent(b, s);
    await control();
    stage = "QUOTA";
    const now = Date.now(),
      today = day(now);
    if (s.next > now || s.busyUntil > now) return failure(stage, 429);
    await stmt(
      "INSERT OR IGNORE INTO records VALUES(?,?)",
      record,
      JSON.stringify(initial()),
    ).run();
    previous = JSON.stringify(s);
    const revision = s.revision + 1;
    s = {
      ...s,
      revision,
      next: now + 60000,
      busyUntil: now + 110000,
      nonce: crypto.randomUUID(),
      log: [...s.log.slice(-39), { step: b.step, at: now, stage: "PENDING" }],
    };
    await save();
    locked = true;
    check(await limit("gubo-flow/day/" + today, 16));
    check(await limit("gubo-flow/intent/" + b.id, 1));
    if (b.step === "quote")
      check(await limit("gubo-flow/quote/" + today + "/" + b.region, 1));
    if (b.step === "preview")
      check(await limit("gubo-flow/preview/" + today, 3));
    if (b.step === "poll") check(await limit("gubo-flow/poll/" + today, 6));
    const key = e.GUBO_FLOW_TEST_KEY!;
    const request = async (
      label: string,
      path: string,
      data?: Row,
      id?: string,
    ) => {
      stage = label;
      await control();
      check(Date.now() < s.busyUntil - 24000 && day(Date.now()) === today);
      const r = await send("https://api.gubo.com.br/v1" + path, {
        method: data ? "POST" : "GET",
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        headers: {
          Authorization: "Bearer " + key,
          Accept: "application/json",
          ...(data ? { "Content-Type": "application/json" } : {}),
          ...(id ? { "Idempotency-Key": id, Prefer: "wait=10" } : {}),
        },
        ...(data ? { body: JSON.stringify(data) } : {}),
        signal: AbortSignal.timeout(22000),
      });
      await control();
      check(
        r.headers.get("Gubo-Modo") === "teste" &&
          !r.redirected &&
          !r.headers.has("Gubo-Idempotencia"),
      );
      // A payment returns 202 by contract. No POST response is proof of settlement.
      if (r.status === 202) {
        stage = "PENDING_202";
        await r.body?.cancel().catch(() => {});
        throw Error();
      }
      if (r.status === 429) {
        stage = "RATE";
        throw Error();
      }
      check(label !== "PAY" && r.status === (data ? 201 : 200));
      const v = await body(r);
      await control();
      check(v.erro == null);
      return v;
    };
    const connection = await request("CONNECTION", "/conexao");
    stage = "SCOPE";
    scopes(connection, key, b.step);
    if (["preview", "quote", "create"].includes(b.step)) {
      const rows = catalog(
        await request("CATALOG", "/catalogo/variantes?limite=10"),
      );
      const hit = rows.find((r: Row) => r.standardSku === sku);
      check(
        hit?.available &&
          rows.filter(
            (r: Row) =>
              r.boundSku === hit.boundSku ||
              r.boundSku === sku ||
              r.standardSku === hit.boundSku,
          ).length === 1,
      );
      if (b.step === "preview") {
        s.aliasDigest = await digest(hit.boundSku);
        s.price = hit.referenceCents;
        s.previewAt = Date.now();
        s.quotes = {};
      } else {
        check(
          fresh(s) &&
            hit.referenceCents === s.price &&
            s.aliasDigest === (await digest(hit.boundSku)),
        );
        if (b.step === "quote") {
          s.quotes[b.region] = quoteView(
            await request("QUOTE", "/fretes/cotacoes", freight(b.region)),
            b.region,
            hit.boundSku,
            Date.now(),
          );
        } else {
          stage = "CREATE";
          s.creationAttempt = crypto.randomUUID();
          s.marker = crypto.randomUUID();
          await save();
          const order = await request(
            "CREATE",
            "/pedidos/por-variante",
            syntheticOrder(s.marker),
            s.creationAttempt,
          );
          s.order = readOrder(order, s, hit.boundSku);
          s.checked = Date.now();
        }
      }
    } else {
      let id = s.order?.id;
      if (!id) {
        const list = await request(
          "LOOKUP",
          "/pedidos?referencia=" + reference + "&limite=2",
        );
        check(
          list.objeto === "lista" &&
            list.tem_mais === false &&
            Array.isArray(list.dados) &&
            list.dados.length === 1 &&
            list.dados[0].modo === "teste" &&
            list.dados[0].referencia === reference,
        );
        id = list.dados[0].id;
      }
      check(orderId(id));
      const data = await request("ORDER", "/pedidos/" + id);
      check(data.id === id);
      const alias = data.itens?.[0]?.sku;
      const match =
        typeof alias === "string" &&
        alias.length <= 64 &&
        (await digest(alias)) === s.aliasDigest;
      const order = readOrder(data, s, match ? alias : sku);
      if (b.step === "pay") {
        check(
          order.state === "aguardando_pagamento" &&
            order.version === s.order.version &&
            order.total === b.cents,
        );
        stage = "PAY";
        s.paymentAttempt = crypto.randomUUID();
        await save();
        await request(
          "PAY",
          "/pedidos/" + id + "/pagar",
          { valor_esperado_centavos: b.cents },
          s.paymentAttempt,
        );
        throw Error();
      }
      s.order = order;
      s.checked = Date.now();
    }
    await control();
    check(Date.now() < s.busyUntil);
    s.busyUntil = 0;
    s.log.at(-1).stage = "OK";
    await save();
    locked = false;
    return reply({ ok: true, flow: await flowStatus(e) });
  } catch {
    if (locked) {
      // Discard uncommitted responses, but keep a committed one-shot fence even
      // on pause, timeout, abrupt termination, or after the UTC day changes.
      s = JSON.parse(previous);
      s.busyUntil = 0;
      s.log.at(-1).stage = stage;
      await save(false).catch(() => {});
    }
    return failure(stage, stage === "QUOTA" ? 429 : 409);
  }
}
async function digest(alias: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(alias)),
    ),
  ).join(".");
}
