import assert from "node:assert/strict";
import test from "node:test";
import { createHmac, randomBytes } from "node:crypto";
import { gates, offlineObserver } from "../src/operations/reconciliation.ts";
import { verifyWebhook } from "../src/shopify.ts";
let network = 0;
globalThis.fetch = async () => {
  network++;
  throw Error("denied");
};
test.after(() => assert.equal(network, 0));
const order = "LAB-O-1",
  sku = "LAB-S-1",
  supplier = "LAB-CJ-1",
  track = "LAB-T-1";
const path = [
  ["capture", 10000],
  ["risk", "cleared", true],
  ["stock", "CN", 2, 99999],
  ["quote", "CN-BR", true, 1500, 499, 301, 100, 3900, 77777],
  ["capital", 3900, true],
  ["receipt", "CJ_APP", supplier, 3900],
  ["approval", "owner", supplier, 3900, true],
  ["paid", 300, supplier, 3900],
  ["packed", 400, supplier],
  ["shipped", 500, supplier, track],
  ["synced", "readback", track],
  ["delivered", 600, track, true],
  ["closed", 700, supplier],
  ["return", "authorized", supplier],
  ["inspect", "received", 400],
  ["refund", "confirmed", 2000],
  ["settle", 300, 7700],
];
function setup() {
  const secret = randomBytes(32).toString("hex"),
    observer = offlineObserver(secret);
  const frame = (i: number, changes = {}) => ({
    id: "LAB-E-" + (i + 1),
    order,
    sku,
    qty: 2,
    isSandbox: 1,
    sequence: i + 1,
    at: i + 1,
    currency: "BRL",
    type: path[i][0],
    values: path[i].slice(1),
    ...changes,
  });
  const sign = (s: string) =>
    createHmac("sha256", secret).update(s).digest("base64");
  const send = (i: number, changes = {}) => {
    const s = JSON.stringify(frame(i, changes));
    return observer.accept(new TextEncoder().encode(s).buffer, sign(s));
  };
  return { secret, observer, frame, sign, send };
}
test("11 • sandbox offline, HMAC bruto, custo entregue, reserva e pagamento separados, retorno e repasse", async () => {
  const { send, observer } = setup();
  assert.deepEqual(gates, {
    post: false,
    sandbox: false,
    real: false,
    writer: false,
    fulfillmentOwner: "CJ_APP",
  });
  for (let i = 0; i < path.length; i++) {
    const res = await Promise.all([send(i), send(i)]);
    assert.deepEqual(res.sort(), ["accepted", "replay"]);
    if (i === 5) {
      assert.equal(observer.inspect(order)?.paid, 0);
      assert.equal(observer.inspect(order)?.reserved, 3900);
    }
  }
  const s = observer.inspect(order)!;
  assert.equal(s.phase, "done");
  assert.equal(s.payout, 7700);
  assert.equal(s.paid, 3900);
  assert.equal(s.netCash, 3400);
  assert.equal(s.sequence, path.length);
  assert.equal(s.refunded, 2000);
  await assert.rejects(send(0, { values: [1] }));
  assert.deepEqual(observer.inspect(order), s);
});
test("11 • bloqueia pedido normal, bytes alterados, duplicidade JSON, PII e eventos sem correlação", async () => {
  const { send, observer, frame, sign, secret } = setup();
  const text = JSON.stringify(frame(0)),
    bytes = new TextEncoder().encode(text).buffer;
  assert.equal(await verifyWebhook(bytes, sign(text), secret), true);
  await assert.rejects(observer.accept(bytes, sign(text + " ")));
  await assert.rejects(observer.accept(bytes, "invalid"));
  for (const bad of [
    "{",
    " " + text,
    text.replace('{"id"', '{"isSandbox":0,"id"'),
  ])
    await assert.rejects(
      observer.accept(new TextEncoder().encode(bad).buffer, sign(bad)),
    );
  for (const changes of [
    { isSandbox: 0 },
    { isSandbox: undefined },
    { currency: "USD" },
    { address: "lab" },
    { sequence: 2 },
    { id: "external" },
    { values: [0] },
  ])
    await assert.rejects(send(0, changes));
  assert.equal(observer.inspect(order), null);
  await send(0);
  for (const changes of [
    { sku: "LAB-S-2" },
    { values: ["pending", true] },
    { qty: 3 },
    { order: "LAB-O-2" },
  ])
    await assert.rejects(send(1, changes));
  assert.equal(observer.inspect(order)?.phase, "risk");
});
test("11 • sem estoque, cotação vencida, saldo errado, envio sem aprovação ou salto de status travam a cadeia", async () => {
  const { observer, send } = setup();
  const bad: Record<number, unknown[]> = {
    2: ["CN", 1, 99999],
    3: ["CN-BR", false, 1500, 499, 301, 100, 3900, 77777],
    4: [1, true],
    5: ["DROPAI", supplier, 3900],
    6: ["owner", supplier, 3900, false],
    7: [300, supplier, 3901],
    8: [500, supplier],
    9: [500, supplier, "tracking"],
    10: ["readback", "LAB-T-3"],
    11: [600, track, false],
    12: [700, "LAB-CJ-2"],
    14: ["requested", 0],
    15: ["confirmed", 10001],
    16: [300, 9700],
  };
  for (let i = 0; i < path.length; i++) {
    const prev = observer.inspect(order);
    if (bad[i]) await assert.rejects(send(i, { values: bad[i] }));
    if (i === 3)
      await assert.rejects(
        send(i, { values: ["CN-BR", true, 1500, 499, 301, 100, 4000, 77777] }),
      );
    if (i === 4) await assert.rejects(send(i, { at: 77777 }));
    if (i === 6)
      await assert.rejects(
        send(i, { type: "paid", values: [300, supplier, 3900] }),
      );
    assert.deepEqual(prev, observer.inspect(order));
    await send(i);
  }
});
test("11 • vínculo de fornecedor exclusivo e conciliação sem devolução", async () => {
  const { observer, send } = setup();
  for (let i = 0; i <= 12; i++) await send(i);
  await send(13, { type: "settle", values: [300, 9700] });
  assert.equal(observer.inspect(order)?.netCash, 5800);
  const other = (i: number) =>
    send(i, { order: "LAB-O-2", id: "LAB-Z-" + (i + 1) });
  for (let i = 0; i <= 4; i++) await other(i);
  await assert.rejects(other(5));
  assert.equal(observer.inspect("LAB-O-2")?.phase, "receipt");
});
