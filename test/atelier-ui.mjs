import {desk} from "../src/desk/registry.ts";
import {seedDraft,domain} from "./desk-fixture.ts";
import {readiness} from "../src/readiness/api.ts";
// Private, disposable SQLite only. No server socket or external transport.
import { createInterface } from "node:readline";
import { sandbox } from "./agent-db.ts";
import { sourceAPI } from "../src/sources/api.ts";
import { validationAPI } from "../src/validation/api.ts";
import { operations } from "../src/operations/api.ts";
import { editorial } from "../src/editorial/api.ts";
import { atelier } from "../src/atelier/api.ts";
import { credentials, gates, transport } from "./order-read-fixture.ts";
import {key as guboKey,gates as guboGates,guboTransport} from "./gubo-fixture.ts";
const { env, db } = sandbox();
seedDraft(db);
db.exec("UPDATE records SET value=json_set(value,'$.paused',json('false'),'$.scheduled',json('false')) WHERE name='control'");
const e = { ...env, ...credentials(), ...gates, SHOP_DOMAIN:domain,...guboGates,GUBO_TEST_API_KEY:guboKey() };
const {send}=transport(e),gubo=guboTransport(e.GUBO_TEST_API_KEY,{accented:true});
globalThis.fetch = async () => {
  throw Error("egress denied");
};
for await (const line of createInterface({ input: process.stdin })) {
  const { path, body } = JSON.parse(line);
  const handler = {
    sources: sourceAPI,
    eligibility: validationAPI,
    atelier,
    editorial,
    procedures: operations,
    readiness,
    desk,
  }[path];
  const response = await (path==="procedures" ? operations(e,body,true,body?.op==="guboRead"?gubo.send:send) : handler(e, body, true));
  console.log(
    JSON.stringify({ status: response.status, data: await response.json() }),
  );
}
db.close();
