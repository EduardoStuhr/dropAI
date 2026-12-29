import { repo } from "./db.ts";
import { laboratory } from "./policy.ts";
import { batchShop, shopStatus } from "./shop-store.ts";
import { ReadError, VERSION, ready } from "./shopify.ts";
import type { Runtime } from "./agents/runtime.ts";
import type { Row } from "./core.ts";

const reasons = {
  VIEWER: "Perfil de leitura. Apenas o administrador titular pode sincronizar.",
  OWNER: "Identidade do titular não confirmada. Verifique a sessão de acesso.",
  ENV: "Leitura externa restrita ao QA autorizado.",
  PAUSED:
    "Pausa global ativa. Não há sincronização enquanto a pausa estiver ativa.",
  DISABLED:
    "Leitura Shopify desligada por configuração. O retrato salvo continua independente.",
  ROTATION: "Rotação da credencial não confirmada.",
  SCOPE: "Escopos de leitura não confirmados. Revisão do titular necessária.",
  EXPIRED: "Token ausente de validade ou expirado. Revisão segura necessária.",
  SETUP: "Configuração de leitura incompleta.",
  BUSY: "Lote em andamento. Atualize o estado antes de continuar.",
  WAIT: "Intervalo de proteção ativo. Aguarde e atualize o estado.",
  LIMIT: "Limite diário de lotes atingido.",
  INVALID: "Solicitação inválida. Atualize o painel.",
};
type Code = keyof typeof reasons;
const quota = () => "shop/" + new Date().toISOString().slice(0, 10);
export async function syncState(
  e: Runtime,
  titular: boolean,
  role: string,
  c: Row,
  shop: Row | null,
  locked = false,
) {
  const { stmt } = repo(e);
  const codes: Code[] = [];
  const last = shop?.last,
    now = Date.now();
  if (role !== "Admin") codes.push("VIEWER");
  else if (!titular) codes.push("OWNER");
  if (e.AGENT_ENV !== "qa" && !laboratory(e)) codes.push("ENV");
  if (c.paused) codes.push("PAUSED");
  if (e.SHOP_READ_ENABLED !== "true") codes.push("DISABLED");
  if (e.SHOP_ROTATED !== "true") codes.push("ROTATION");
  if (e.SHOP_SCOPE_CONFIRMED !== "true") codes.push("SCOPE");
  if (
    e.SHOP_TOKEN &&
    !(Date.parse(e.SHOP_TOKEN_EXPIRES_AT || "") > now + 60000)
  )
    codes.push("EXPIRED");
  else if (!ready({ ...e, SHOP_READ_ENABLED: "true" })) codes.push("SETUP");
  if (locked || (last?.state === "open" && last.lease > now))
    codes.push("BUSY");
  if (last?.resume > now && last.state === "open") codes.push("WAIT");
  if (
    ((await stmt("SELECT n FROM quota WHERE k=?", quota()).first<number>(
      "n",
    )) ?? 0) >= 100
  )
    codes.push("LIMIT");
  return {
    allowed: !codes.length,
    codes,
    messages: codes.map((k) => reasons[k]),
    resumeAt:
      last?.state === "open" ? Math.max(last.resume, last.lease) || null : null,
    expiredBatch: last?.state === "open" && now - last.started >= 86400000,
    scopeIssue: last?.policy?.allowed === false,
    lastError: last?.error || null,
    next: last?.state === "open" ? { run: last.run, page: last.pages } : null,
  };
}
export async function runShop(
  e: Runtime,
  b: Row,
  probe: boolean,
  titular: boolean,
  role: string,
  send: typeof fetch = fetch,
) {
  const { get, stmt, log, limit } = repo(e);
  const respond = (v: Row, status = 200) =>
    Response.json(v, { status, headers: { "Cache-Control": "no-store" } });
  const deny = async (code: Code) => {
    await log("Shopify", "Leitura recusada", "Recusado", {
      summary: "SHOP_" + code,
    }).run();
    return respond(
      { error: reasons[code], code },
      code === "OWNER" || code === "VIEWER"
        ? 403
        : code === "LIMIT"
          ? 429
          : 409,
    );
  };
  if (role !== "Admin") return deny("VIEWER");
  if (!titular) return deny("OWNER");
  const keys = probe ? ["op", "id", "page"] : ["actor", "run", "page"];
  const run = probe ? b.id : b.run;
  if (
    Object.keys(b).length !== 3 ||
    !keys.every((k) => Object.hasOwn(b, k)) ||
    typeof run !== "string" ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run) ||
    !Number.isSafeInteger(b.page) ||
    b.page < 0
  )
    return deny("INVALID");
  const state = await syncState(
    e,
    titular,
    role,
    await get("control"),
    await shopStatus(e),
    !!(await stmt("SELECT 1 FROM locks WHERE until_ms>?", Date.now()).first()),
  );
  if (state.codes.length) return deny(state.codes[0]);
  if (!(await limit(quota(), 100))) return deny("LIMIT");
  const record = (status: string) =>
    stmt(
      "INSERT OR REPLACE INTO provider_checks(service,checked,mode,status,origin) VALUES('Shopify',?,?,?,?)",
      Date.now(),
      "GraphQL " + VERSION,
      status,
      laboratory(e) ? "Fixture interceptada" : "Externo • QA",
    ).run();
  try {
    const value = await batchShop(
      { ...e, requireVersion: true },
      run,
      b.page,
      send,
    );
    if (!value.replayed)
      await record(
        value.complete
          ? "Retrato validado"
          : "Lote lido • retrato ainda em preparação",
      );
    return respond(probe ? { value } : value);
  } catch (err) {
    const error =
      err instanceof ReadError ? err.message : "Sincronização interrompida";
    await log("Shopify", "Leitura recusada", "Recusado", {
      summary: "SHOP_BATCH",
    }).run();
    return respond({ error }, 409);
  }
}
