// Local browser harness. The HTTP/auth boundary has its own Worker tests.
import { createInterface } from "node:readline";
import { sandbox } from "./agent-db.ts";
import { engine } from "../src/engine.ts";
import { responseFixture } from "./activation.mjs";
const { env } = sandbox();
globalThis.fetch = async (url, opts) => {
  if (url !== "https://api.openai.com/v1/responses")
    throw Error("Unexpected transport");
  return responseFixture(url, opts);
};
for await (const line of createInterface({ input: process.stdin })) {
  const { path, body } = JSON.parse(line);
  const r = await engine(env, body, new URL(path).searchParams, true);
  console.log(JSON.stringify({ status: r.status, body: await r.json() }));
}
