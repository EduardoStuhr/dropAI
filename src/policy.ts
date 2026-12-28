import type { Row } from "./core.ts";
// Only the test entry point injects executable dependencies. No request value or
// Workers string binding can select the laboratory.
export type Lab = {
  AGENT_ENV?: string;
  testTransport?: () => boolean;
  lab?: Row;
};
export const laboratory = (e: Lab) =>
  e.AGENT_ENV === "fixture" &&
  typeof e.testTransport === "function" &&
  e.testTransport() === true;
export const policy = (e: Lab) => (laboratory(e) ? "lab" : "live-v1");
export const archive =
  "Histórico anterior • evidência não verificada • uso decisório bloqueado";
export function archiveTask(t: Row) {
  return {
    id: t.id,
    seq: t.seq,
    run: t.run,
    actor: t.actor,
    state: t.state,
    created: t.created,
    updated: t.updated,
    mode: t.mode,
    kind: "Histórico",
    sender: "Arquivo",
    goal: archive,
    parents: "[]",
    attempts: t.attempts,
    priority: t.priority,
    deadline: t.deadline,
    archived: true,
    model: t.model,
    inputs: t.inputs,
    outputs: t.outputs,
    charge: t.charge,
    reserved: t.reserved,
  };
}
export function activityRow(x: Row) {
  const safe =
    /^(Login|Sincronizar|Lote|Leitura recusada|Controle • (paused|scheduled|level)|Motor • (tick|operator|budget|revoke|create|pause|resume|cancel|retry|approve|deny))$/.test(
      x.task,
    );
  return {
    id: x.id,
    at: x.at,
    actor:
      safe && ["Admin", "Leitura", "Shopify", "Acesso"].includes(x.actor)
        ? x.actor
        : "Arquivo",
    task: safe ? x.task : "Histórico",
    status: [
      "Erro",
      "Recusado",
      "Concluído",
      "Solicitado",
      "Bloqueado",
    ].includes(x.status)
      ? x.status
      : "Registrado",
    summary: safe
      ? x.task === "Leitura recusada" &&
        /^SHOP_(?:VIEWER|OWNER|ENV|PAUSED|DISABLED|ROTATION|SCOPE|EXPIRED|SETUP|BUSY|WAIT|LIMIT|INVALID|BATCH)$/.test(
          x.summary,
        )
        ? x.summary
        : null
      : archive,
  };
}
