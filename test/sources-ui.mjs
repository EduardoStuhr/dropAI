// Browser-only fixture. Read the real handler over stdin, SQLite in memory, no remote network.
import { createInterface } from "node:readline";
import { sandbox } from "./agent-db.ts";
import { sourceAPI } from "../src/sources/api.ts";
import { settings } from "./access-fixtures.mjs";
const { env, db } = sandbox();
const e = { ...env, ...settings().env, BCB_READ_ENABLED: "true" };
let requests = 0;
globalThis.fetch = async () => {
  throw Error("egress denied");
};
const mock = async (url) => {
  if (
    !url.startsWith("https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados?") ||
    ++requests > 1
  )
    throw Error("unexpected call");
  return Response.json([
    { data: new URL(url).searchParams.get("dataFinal"), valor: "5.1234" },
  ]);
};
for await (const line of createInterface({ input: process.stdin })) {
  const r = await sourceAPI(e, JSON.parse(line), true, mock);
  console.log(JSON.stringify({ status: r.status, data: await r.json() }));
}
db.close();
