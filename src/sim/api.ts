import { owner } from "../reviews.ts";
import { repo } from "../db.ts";
import type { Row } from "../core.ts";
import {
  init,
  advance,
  Conflict,
  matches,
  replay,
  type Run,
} from "./engine.ts";
import {
  findScenario,
  limits,
  ownerOnly,
  projects,
  validRun,
  version,
} from "./fixtures.ts";
const live =
  "(SELECT json_extract(value,'$.paused')=0 FROM records WHERE name='control')";
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const deny = (error: string, status = 409) => reply({ error }, status);
export async function simulate(
  r: Request,
  e: { DB: D1Database; REVIEW_OWNER_SHA256?: string },
  role: string,
  body: Row,
) {
  const { stmt } = repo(e);
  const params = new URL(r.url).searchParams,
    project = params.get("project") || "",
    run = params.get("run") || "";
  if (!projects.includes(project) || (run && !validRun(run)))
    return deny("Projeto ou execução inválida", 400);
  const admin = role === "Admin",
    authorized = owner(r, e, role);
  const load = async () => {
    const text = await stmt(
      "SELECT snapshot FROM demo_runs WHERE project=? AND run=?",
      project,
      run,
    ).first<string>("snapshot");
    return text ? (JSON.parse(text) as Run) : null;
  };
  const state = run ? await load() : null;
  if (r.method === "GET") {
    if (run && !state) return deny("Execução não encontrada", 404);
    const runs = (
      await stmt(
        "SELECT run,seq,json_extract(snapshot,'$.scenario') scenario FROM demo_runs WHERE project=? ORDER BY run DESC",
        project,
      ).all()
    ).results;
    const rejected = state
      ? (
          await stmt(
            "SELECT seq,hour,reason FROM demo_rejections WHERE project=? AND run=? ORDER BY id DESC",
            project,
            run,
          ).all()
        ).results
      : [];
    return reply({ admin, authorized, runs, state, rejected });
  }
  if (!admin || r.method !== "POST")
    return deny("Somente administração local", 403);
  if (!run) return deny("Execução obrigatória", 400);
  // Log a closed reason only. Never persist untrusted input or write to the generic audit queue.
  async function reject(reason: string, status = 409) {
    await stmt(
      `INSERT INTO demo_rejections(project,run,seq,hour,reason)
 SELECT project,run,seq,json_extract(snapshot,'$.hour'),? FROM demo_runs WHERE project=? AND run=?
 AND (SELECT count(*) FROM demo_rejections WHERE project=? AND run=?)<?`,
      reason,
      project,
      run,
      project,
      run,
      limits.rejections,
    ).run();
    return deny(reason, status);
  }
  if (body.op === "start") {
    const scenario = findScenario(body.scenario);
    if (
      !scenario ||
      !matches(body, {
        op: "start",
        version,
        project,
        run,
        scenario: scenario.id,
      })
    )
      return reject("Dados de início inválidos", 400);
    const fresh = init(project, run, scenario.id);
    const result = await stmt(
      `INSERT OR IGNORE INTO demo_runs(project,run,seq,snapshot) SELECT ?,?,0,? WHERE ${live}`,
      project,
      run,
      JSON.stringify(fresh),
    ).run();
    if (result.meta.changes) return reply({ state: fresh });
    const old = await load();
    return old?.scenario === scenario.id && old.version === version
      ? reply({ state: old, replayed: true })
      : reject("Pausa ou identificador em uso");
  }
  if (!state) return deny("Execução desconhecida", 404);
  if (ownerOnly(body.packet?.kind) && !authorized)
    return reject("Titular obrigatório", 403);
  let next: Run;
  try {
    next = advance(state, body, authorized);
  } catch (err) {
    if (err instanceof Conflict) return reject(err.message);
    throw err;
  }
  if (next === state) return reply({ state, replayed: true });
  // CAS includes the global emergency gate at write time, not just at read time.
  const result = await stmt(
    `UPDATE demo_runs SET seq=?,snapshot=? WHERE project=? AND run=? AND seq=? AND ${live}`,
    next.seq,
    JSON.stringify(next),
    project,
    run,
    state.seq,
  ).run();
  if (result.meta.changes) return reply({ state: next });
  const current = await load();
  if (current && replay(current, body))
    return reply({ state: current, replayed: true });
  return reject("Pausa global ou conflito de sequência");
}
