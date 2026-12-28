// Local workerd only. All credentials and Access assertions are generated in memory.
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";

export async function loginQA(mf, options, request, jwt) {
  const old = randomUUID(),
    exact = "  ação ! + & " + randomUUID() + "  ";
  const sha = (value) =>
    createHash("sha256").update(value, "utf8").digest("hex");
  const current = execFileSync(
    "python3",
    [
      "-c",
      "import hashlib,sys;sys.stdout.write(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())",
    ],
    { input: exact, encoding: "utf8" },
  );
  assert.ok(current === sha(exact));
  const enabled = new Date(Date.now() - 5000).toISOString();
  const db = () => mf.getD1Database("DB");
  const rotate = async (binding, from) => {
    await mf.setOptions(
      options({
        ...(binding === undefined ? {} : { ADMIN_HASH: binding }),
        ...(from === undefined ? {} : { QA_LOGIN_DIAGNOSTICS_FROM: from }),
      }),
    );
  };
  const login = (password, token = jwt, origin) =>
    request("/api/login", token, "", { password }, origin);
  const state = async (cookie) =>
    (await request("/api/state", jwt, cookie)).status;
  const last = async () =>
    (await db())
      .prepare(
        "SELECT id,status,result FROM activity WHERE actor='Acesso' AND task='Login' ORDER BY id DESC LIMIT 1",
      )
      .first();
  const rejected = async (password, category) => {
    const before = (await last())?.id;
    const r = await login(password);
    assert.equal(r.status, 401);
    assert.equal(r.headers.has("set-cookie"), false);
    assert.ok(
      JSON.stringify(await r.json()) ===
        JSON.stringify({ error: "Acesso recusado" }),
    );
    const event = await last();
    assert.notEqual(event.id, before);
    assert.equal(event.status, "Recusado");
    assert.ok(
      event.result ===
        JSON.stringify(category ? { adminBinding: category } : {}),
    );
  };
  await test("05B.3 • Admin sem VIEWER_HASH, pausa, UTF-8 e rotação no mesmo D1", async () => {
    await (
      await db()
    )
      .prepare(
        "UPDATE records SET value=json_set(value,'$.paused',json('true'),'$.level',1) WHERE name='control'",
      )
      .run();
    await rotate(sha(old));
    const first = await login(old);
    assert.equal(first.status, 200);
    const cookie = first.headers.get("set-cookie").split(";")[0];
    assert.equal(await state(cookie), 200);
    await rotate(current, enabled);
    assert.equal(await state(cookie), 401);
    await rejected(old, "divergente");
    const valid = await login(exact);
    assert.equal(valid.status, 200);
    const second = valid.headers.get("set-cookie").split(";")[0];
    const res = await request("/api/state", jwt, second);
    assert.equal(res.status, 200);
    const { control, role } = await res.json();
    assert.ok(control.paused && control.level === 1 && role === "Admin");
    await rejected(exact.trim(), "divergente");
    await rejected(exact.normalize("NFD"), "divergente");
    await rejected(current, "divergente");
  });
  await test("05B.3 • formato, ausência e divergência só no evento privado", async () => {
    // Fresh synthetic quota window. Never remove login events.
    await (
      await db()
    )
      .prepare("DELETE FROM quota WHERE k LIKE 'login/%'")
      .run();
    for (const [binding, category] of [
      [undefined, "binding_ausente"],
      [{ invalid: true }, "formato_invalido"],
      [current + "\n", "formato_invalido"],
      [current.toUpperCase(), "formato_invalido"],
      [Buffer.from(current, "hex").toString("base64"), "formato_invalido"],
      [exact, "formato_invalido"],
      [sha(exact + "\n"), "divergente"],
      [sha(current), "divergente"],
    ]) {
      await rotate(binding, enabled);
      await rejected(exact, category);
    }
  });
  await test("05B.3 • opt-in temporário, titular obrigatório, CSRF e quota antes da auditoria", async () => {
    for (const from of [
      undefined,
      new Date(Date.now() - 16 * 60000).toISOString(),
      new Date(Date.now() + 60000).toISOString(),
    ]) {
      await rotate(current, from);
      await rejected(old);
    }
    await rotate(current, enabled);
    const before = (await last()).id;
    assert.equal((await login(old, "")).status, 403);
    assert.equal(
      (await login(old, jwt, "https://example.invalid")).status,
      403,
    );
    assert.equal((await login("")).status, 401);
    // Fix quota explicitly even across a 10-minute boundary in CI.
    const d = await db();
    const bucketKey = await d
      .prepare("SELECT k FROM quota WHERE k LIKE 'login/%' LIMIT 1")
      .first("k");
    const key = bucketKey.split("/").at(-1);
    for (const bucket of [0, 1]) {
      await d
        .prepare("INSERT OR REPLACE INTO quota(k,n) VALUES(?,12)")
        .bind("login/" + (Math.floor(Date.now() / 600000) + bucket) + "/" + key)
        .run();
    }
    assert.equal((await login(exact)).status, 429);
    assert.equal((await last()).id, before);
    assert.equal(
      await d.prepare("SELECT count(*) n FROM ledger").first("n"),
      0,
    );
  });
}
