import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adapter,
  agentContract,
  evidence,
  providers,
  type Provider,
} from "../src/evidence.ts";

test("Nove fontes inativas com metadados e fixtures sem saída de rede", (t) => {
  const net = t.mock.method(globalThis, "fetch", async () => {
    throw Error("Bloqueado");
  });
  const keys = Object.keys(providers) as Provider[];
  assert.equal(keys.length, 9);
  for (const k of keys) {
    const c = adapter(k);
    assert.equal(c.descriptor.enabled, false);
    assert.equal(c.status().origin, "indisponível");
    assert.ok(
      [
        c.descriptor.terms,
        c.descriptor.docs,
        c.descriptor.cost,
        c.descriptor.limit,
        c.descriptor.reviewed,
      ].every(Boolean),
    );
    const r = c.fixture(
      { kind: "signal", ref: "TEST-1", label: "TEST-sinal" },
      Date.now(),
    );
    assert.equal(r.proof.approvedSupplier, false);
    assert.equal(r.proof.origin, "simulado");
  }
  assert.equal(net.mock.callCount(), 0);
});
test("Cotação sem frete não vira custo completo e varejo não homologa fornecedor", () => {
  const sample = {
    ref: "TEST-1",
    kind: "offer" as const,
    unit: 7,
    currency: "BRL",
    freight: null,
  };
  assert.equal(adapter("ali").fixture(sample, Date.now()).landed, null);
  assert.equal(
    adapter("cj").fixture({ ...sample, freight: 3 }, Date.now()).landed,
    10,
  );
  assert.equal(
    adapter("ml").fixture(sample, Date.now()).proof.approvedSupplier,
    false,
  );
  assert.throws(() =>
    adapter("cj").fixture({ ...sample, ref: "real" }, Date.now()),
  );
  assert.throws(() => adapter("trends").fixture(sample, Date.now()));
  assert.throws(() =>
    adapter("cj").fixture({ ...sample, freight: -1 }, Date.now()),
  );
});
test("Proveniência distingue retrato atual, vencido e sem data", () => {
  const now = Date.now();
  for (const [time, expected] of [
    [now, "sincronizado"],
    [now - 86400001, "desatualizado"],
    [null, "indisponível"],
    [now + 1, "indisponível"],
  ] as const)
    assert.equal(
      evidence("TEST", "sincronizado", time, "TEST", now).origin,
      expected,
    );
  for (const [name, expected] of Object.entries({
    ATLAS: "importado",
    MERCURY: "estimado",
    APOLLO: "simulado",
    TITAN: "importado",
    NEXUS: "estimado",
    SENTINEL: "estimado",
  })) {
    const v = agentContract(name, { data: now }, now, [])!;
    assert.equal(v.analysis.origin, expected);
    assert.equal(v.base.origin, "importado");
    assert.equal(v.shop.origin, "sincronizado");
    assert.equal(
      agentContract(name, { synthetic: true }, undefined, [])!.analysis.origin,
      "simulado",
    );
  }
});
