// Use only against local Wrangler with a private dataset.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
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
  return r.headers.get("set-cookie").split(";")[0];
};
const get = (path, cookie = "") =>
  fetch(url + "/api/" + path, { headers: { cookie } });
assert.equal((await get("data?k=Produtos")).status, 401);
assert.equal((await post("login", { password: "wrong" })).status, 401);
const c = await login(readFileSync("private/access.txt", "utf8").trim());
assert.equal(
  (await post("control", { key: "level", value: 3 }, c)).status,
  400,
);
assert.equal(
  (await post("run", { actor: "ATLAS" }, c, "https://example.com")).status,
  403,
);
assert.equal((await post("ai", { actor: "ATLAS" }, c)).status, 400);
if (process.env.LOCAL_READER) {
  const v = await login(process.env.LOCAL_READER);
  assert.equal((await get("state", v)).status, 200);
  assert.equal((await post("run", { actor: "ATLAS" }, v)).status, 403);
}
if (process.env.LOCAL_HOOK) {
  const body = "{}",
    id = crypto.randomUUID();
  const evt = (sig) =>
    fetch(url + "/api/webhook", {
      method: "POST",
      body,
      headers: {
        "x-shopify-hmac-sha256": sig,
        "x-shopify-topic": "orders/create",
        "x-shopify-event-id": id,
        "x-shopify-shop-domain": "example.myshopify.com",
      },
    });
  const events = async () => (await (await get("state", c)).json()).events;
  const before = await events();
  assert.equal((await evt("invalid")).status, 401);
  for (let i = 0; i < 2; i++)
    assert.equal(
      (
        await evt(
          createHmac("sha256", process.env.LOCAL_HOOK)
            .update(body)
            .digest("base64"),
        )
      ).status,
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
