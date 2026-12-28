// Local Wrangler or injected isolated workerd only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
export async function exercise(fetch, pass, reader, hook) {
  const url = "http://127.0.0.1:8788";
  const post = (path, body = {}, cookie = "", Origin = url) =>
    fetch(url + "/api/" + path, {
      method: "POST",
      headers: { cookie, Origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const login = async (password) => {
    const r = await post("login", { password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie");
    for (const attr of ["Secure", "HttpOnly", "SameSite=Strict", "Path=/"])
      assert.ok(cookie.includes(attr));
    return cookie.split(";")[0];
  };
  const get = (path, cookie = "") =>
    fetch(url + "/api/" + path, { headers: { cookie } });
  for (const route of [
    "state",
    "engine",
    "shop?kind=products",
    "data?k=Produtos",
    "result?id=1",
  ]) {
    const response = await get(route);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(Object.keys(await response.json()), ["error"]);
  }
  assert.equal((await post("login", { password: [] })).status, 401);
  assert.equal((await post("engine", { op: "tick" })).status, 401);
  assert.equal((await post("login", { password: "wrong" })).status, 401);
  const c = await login(pass);
  assert.equal(
    (await post("control", { key: "level", value: 3 }, c)).status,
    400,
  );
  assert.equal(
    (await post("run", { actor: "ATLAS" }, c, "https://example.com")).status,
    403,
  );
  assert.equal((await post("ai", { actor: "ATLAS" }, c)).status, 400);
  if (reader) {
    const v = await login(reader);
    assert.equal((await get("state", v)).status, 200);
    assert.equal((await post("run", { actor: "ATLAS" }, v)).status, 403);
    for (const op of [
      "revoke",
      "operator",
      "remember",
      "create",
      "approve",
      "budget",
    ])
      assert.equal((await post("engine", { op }, v)).status, 403);
    assert.equal(
      (await post("control", { key: "scheduled", value: true }, v)).status,
      403,
    );
  }
  if (hook) {
    const body = "{}",
      id = crypto.randomUUID();
    const evt = (sig, topic = "products/update") =>
      fetch(url + "/api/webhook", {
        method: "POST",
        body,
        headers: {
          "x-shopify-hmac-sha256": sig,
          "x-shopify-topic": topic,
          "x-shopify-event-id": id,
          "x-shopify-shop-domain": "example.myshopify.com",
        },
      });
    const events = async () => (await (await get("state", c)).json()).events;
    const before = await events();
    assert.equal((await evt("invalid")).status, 401);
    assert.equal(
      (
        await evt(
          createHmac("sha256", hook).update(body).digest("base64"),
          "orders/create",
        )
      ).status,
      401,
    );
    for (let i = 0; i < 2; i++)
      assert.equal(
        (await evt(createHmac("sha256", hook).update(body).digest("base64")))
          .status,
        200,
      );
    assert.equal(await events(), before + 1);
  }
  const control = (key, value) => post("control", { key, value }, c);
  await control("paused", true);
  assert.equal((await post("run", { actor: "ATLAS" }, c)).status, 409);
  await control("paused", false);
  await control("scheduled", true);
  try {
    const old = (await (await get("state", c)).json()).logs[0].id;
    const r = await fetch(url + "/__scheduled?cron=15+10+*+*+*");
    assert.equal(r.status, 200);
    const logs = (await (await get("state", c)).json()).logs;
    assert.equal(
      logs.filter(
        (l) =>
          l.id > old && l.task.startsWith("Agenda") && l.status === "Concluído",
      ).length,
      4,
    );
  } finally {
    await control("scheduled", false);
  }
  await post("logout", {}, c);
  assert.equal((await get("state", c)).status, 401);
  console.log("OK • access, CSRF, quota, stop, scheduled batch and revocation");

  const admin = await login(pass);
  const job = async (op, x = {}) => {
    const res = await post("engine", { op, ...x }, admin);
    const body = await res.json();
    assert.equal(res.status, 200, body.error);
    return body;
  };
  const status = async () => (await get("engine", admin)).json();
  const ops = (await status()).ops;
  assert.equal(ops.length, 10);
  assert.equal(
    (
      await post(
        "engine",
        { op: "budget", daily: 1, monthly: 1, calls: 1 },
        admin,
      )
    ).status,
    400,
  );
  if (reader) {
    const view = await login(reader);
    assert.equal((await post("engine", { op: "tick" }, view)).status, 403);
  }
  const create = (
    actor,
    mode = "Local",
    flow = false,
    id = crypto.randomUUID(),
  ) =>
    job("create", {
      actor,
      mode,
      flow,
      id,
      goal: "Analisar P01 em 50 pedidos",
      priority: 3,
    });
  await job("remember", { actor: "*", body: "Validar fontes e hipóteses" });
  const { run } = await create("NEXUS", "Local", true);
  await create("NEXUS", "Local", true, run);
  assert.equal(
    (
      await post(
        "engine",
        {
          op: "create",
          goal: "Outro objetivo",
          actor: "NEXUS",
          id: run,
          priority: 3,
          mode: "Local",
          flow: true,
        },
        admin,
      )
    ).status,
    409,
  );
  const chain = async () => (await status()).tasks.filter((t) => t.run === run);
  assert.equal((await chain()).length, 7);
  await job("pause", { id: run + "-0" });
  assert.equal((await job("tick")).processed, null);
  await job("resume", { id: run + "-0" });
  await Promise.all([job("tick"), job("tick")]);
  for (let i = 0; i < 6; i++) await job("tick");
  const done = await chain();
  assert.equal(done.length, 7);
  const ordered = done.slice().reverse();
  assert.deepEqual(
    ordered.map((t) => t.actor),
    ["NEXUS", "ATLAS", "MERCURY", "TITAN", "APOLLO", "SENTINEL", "NEXUS"],
  );
  for (const [i, task] of ordered.entries()) {
    assert.deepEqual(
      JSON.parse(task.parents),
      ordered.slice(0, i).map((t) => t.id),
    );
    assert.equal(task.sender, i ? "NEXUS" : "Admin");
    assert.equal(task.mode, "Local");
  }
  assert.ok(JSON.parse(ordered[1].result).items.length > 0);
  assert.equal(JSON.parse(ordered[4].result).items.length, 3);
  assert.equal(JSON.parse(ordered[6].result).items.length, 6);
  for (const entry of ordered) {
    const { provenance } = JSON.parse(entry.result);
    assert.ok(provenance?.purpose);
    assert.equal(provenance.analysis.approvedSupplier, false);
  }
  assert.equal(JSON.parse(ordered[6].result).provenance.upstream.length, 6);
  console.log(
    "OK • fluxo determinístico, pais, remetentes, cenários e consolidação",
  );
  assert.ok(done.every((t) => t.state === "Concluída" && t.attempts === 1));
  assert.ok(
    (await status()).mem.some(
      (m) => m.actor === "*" && m.source === run + "-6",
    ),
  );
  for (const a of ["ORION", "PIXEL", "VISION", "IRIS"]) {
    const task = await create(a);
    await job("tick");
    assert.equal(
      (await status()).tasks.find((t) => t.run === task.run).state,
      "Concluída",
    );
  }
  const off = await create("ATLAS", "Web");
  await job("tick");
  assert.equal(
    (await status()).tasks.find((t) => t.run === off.run).state,
    "Aguardando integração",
  );
  await job("cancel", { id: off.run + "-0" });
  assert.equal((await status()).ledger.length, 0);
  const ap = (await (await get("state", admin)).json()).approvals.find((a) =>
    a.title.includes(run),
  );
  assert.equal(
    (await post("decision", { value: "Recusada", id: ap.id }, admin)).status,
    200,
  );
  assert.equal(
    (await post("decision", { value: "Aprovada", id: ap.id }, admin)).status,
    409,
  );
  const testTask = await create("APOLLO");
  const pending = async () =>
    (await status()).tasks.find((t) => t.run === testTask.run);
  const cron = async () =>
    assert.equal(
      (
        await fetch(
          url + "/__scheduled?cron=" + encodeURIComponent("*/5 * * * *"),
        )
      ).status,
      200,
    );
  await post("control", { key: "paused", value: true }, admin);
  await cron();
  assert.equal((await pending()).attempts, 0);
  assert.equal((await pending()).state, "Pendente");
  assert.equal((await post("engine", { op: "tick" }, admin)).status, 409);
  await post("control", { key: "paused", value: false }, admin);
  await cron();
  await cron();
  assert.equal((await pending()).attempts, 1);
  assert.equal((await pending()).state, "Concluída");
  console.log("OK • emergência, Cron local de 5 min, retomada única");
  await job("revoke");
  assert.equal((await get("engine", admin)).status, 401);
  console.log(
    "OK • 10 perfis, fluxo, chat, memória, bloqueio, orçamento, concorrência, deduplicação, revisão e revogação",
  );
}
if (import.meta.main)
  await exercise(
    fetch,
    readFileSync("private/access.txt", "utf8").trim(),
    process.env.LOCAL_READER,
    process.env.LOCAL_HOOK,
  );
