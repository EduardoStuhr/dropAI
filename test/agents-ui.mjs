// Local browser harness. The HTTP/auth boundary has its own Worker tests.
import { createInterface } from "node:readline";
import { sandbox } from "./agent-db.ts";
import { engine } from "../src/engine.ts";
import { responseFixture } from "./activation.mjs";
import { randomBytes, randomUUID } from "node:crypto";
import { settings } from "./access-fixtures.mjs";
import { ownerCJ } from "../src/cj-auth.ts";
import {
  creativeCases,
  emptyCatalog,
  matrix,
  message,
  store,
} from "./profile-fixtures.ts";
const { env, db } = sandbox();
env.SHOP_DOMAIN = store;
emptyCatalog(db);
// Server fixture only. No bindings are forwarded to the browser.
const expiry = new Date(Date.now() + 86400000).toISOString();
env.cjVault = ownerCJ(
  {
    ...settings().env,
    DB: env.DB,
    CJ_AUTH_ENABLED: "true",
    CJ_ROTATED: "true",
    CJ_READ_ENABLED: "true",
    CJ_DAILY_POINTS: "10",
    CJ_REQUEST_POINTS: "10",
    CJ_API_KEY: randomUUID(),
    CJ_VAULT_KEY: randomBytes(32).toString("base64"),
  },
  async (url) => {
    if (
      url ===
      "https://developers.cjdropshipping.com/api2.0/v1/authentication/getAccessToken"
    )
      return Response.json({
        code: 200,
        result: true,
        data: {
          accessToken: randomUUID(),
          refreshToken: randomUUID(),
          accessTokenExpiryDate: expiry,
          refreshTokenExpiryDate: expiry,
        },
      });
    if (
      url ===
      "https://developers.cjdropshipping.com/api2.0/v1/product/variant/query?variantSku=CJGJ1734054-Gray"
    )
      return Response.json({
        code: 200,
        result: true,
        data: process.argv.includes("--empty-c4")
          ? []
          : [
              {
                variantSku: "CJGJ1734054-Gray",
                vid: randomUUID(),
                variantWeight: 30,
                variantSellPrice: "3.14",
              },
            ],
      });
    throw Error("Unexpected transport");
  },
);
env.CJ_DAILY_POINTS = env.CJ_REQUEST_POINTS = "10";
globalThis.fetch = async (url, opts) => {
  if (url !== "https://api.openai.com/v1/responses")
    throw Error("Unexpected transport");
  const b = JSON.parse(opts.body);
  const creative = creativeCases.find((x) =>
    b.instructions.startsWith("Perfil " + x.actor + "."),
  );
  if (creative && b.input.length === 3) {
    if (JSON.parse(b.input[2].output).subject !== "mala")
      throw Error("Unexpected evidence");
    const input = JSON.parse(b.input[0].content);
    const answer =
      input.objective === "Teste de comando"
        ? "Use a cor azul."
        : creative.answer;
    return Response.json({
      status: "completed",
      usage: {
        input_tokens: creative.usage[1][0],
        output_tokens: creative.usage[1][1],
      },
      output: [message(answer, "sem_prova")],
    });
  }
  if (b.input.length === 3 && b.instructions.startsWith("Perfil MERCURY.")) {
    const x = JSON.parse(b.input[2].output);
    if (x.products !== 0 || x.locations !== 1 || x.available !== null)
      throw Error("Unexpected evidence");
    const [, , , answer, verdict] = matrix.find((row) => row[0] === "MERCURY");
    const fail = JSON.parse(b.input[0].content).objective === "Teste de recusa";
    return Response.json({
      status: "completed",
      usage: { input_tokens: 302, output_tokens: 57 },
      output: [message(fail ? "<b>Conteúdo recusado</b>" : answer, verdict)],
    });
  }
  return responseFixture(url, opts);
};
for await (const line of createInterface({ input: process.stdin })) {
  const { path, body } = JSON.parse(line);
  const execution = ["prepareCJ", "confirmCJ"].includes(body?.op)
    ? { ...env, AGENT_ENV: "qa" }
    : env;
  const r = await engine(execution, body, new URL(path).searchParams, true);
  console.log(JSON.stringify({ status: r.status, body: await r.json() }));
}
