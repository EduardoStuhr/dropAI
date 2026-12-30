import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sandbox } from "./agent-db.ts";
import { editorial } from "../src/editorial/api.ts";
import { outline, validPlan, brDay, deadline } from "../src/editorial/plan.ts";
import { atelier } from "../src/atelier/api.ts";
import { handle } from "../src/agents/tools.ts";
import { gapAnswers, supported } from "../src/agents/answer.ts";
globalThis.fetch = async () => {
  throw Error("no network");
};
function lab(t: any) {
  const { env, db } = sandbox();
  let now = Date.parse("2026-12-29T01:00:00Z");
  const real = Date.now;
  Date.now = () => now;
  t.after(() => {
    Date.now = real;
    db.close();
  });
  const e = { ...env, AGENT_ENV: "qa", QA_ACCESS_AUTH_ENABLED: "true" };
  const send = (b: any = null) => editorial(e, b, true);
  const style = (version = 0, brief = true) =>
    atelier(
      e,
      {
        id: randomUUID(),
        version,
        direction: "organic",
        face: "sans",
        palette: "clay",
        brief,
      },
      true,
    );
  const save = (id = randomUUID(), version = 0) => ({
    id: version ? randomUUID() : id,
    version,
    plan: id,
    op: "save",
    style: 1,
    day: "2026-12-28",
    format: "reel",
    focus: "shape",
    framing: "wide",
    finish: "fade",
    experiment: "ending",
  });
  const decide = (plan: string, version = 1, decision = "approve") => ({
    id: randomUUID(),
    plan,
    version,
    op: "decide",
    decision,
    privacy: decision === "approve",
    rights: decision === "approve",
    share: decision === "approve",
  });
  const tool = async (actor = "VISION"): Promise<any> =>
    handle(
      e,
      {
        actor,
        input_policy: "live-v1",
        mode: "Assistida",
        kind: "evidence:cabos",
      },
      {
        type: "function_call",
        name: "evidence",
        call_id: "offline",
        arguments: '{"subject":"cabos"}',
      },
    );
  const pause = () =>
    db.exec(
      "UPDATE records SET value=json_set(value,'$.paused',1) WHERE name='control'",
    );
  return {
    e,
    db,
    send,
    style,
    save,
    decide,
    tool,
    pause,
    expire: () => (now += 7200000),
  };
}
test("08B • agenda sem seed, campos incompatíveis, tentativa de publicação, escopo e quota", async (t) => {
  const { e, send, save, db } = lab(t);
  const b = { ...save(), style: null };
  const s = await (await send()).json();
  assert.deepEqual(s.list, []);
  assert.ok(Object.values(s.proof).every((x) => x === null));
  assert.equal((await editorial(e, b, false)).status, 403);
  assert.equal(
    (await editorial({ ...e, AGENT_ENV: "prod" }, b, true)).status,
    403,
  );
  for (const patch of [
    { op: "publish" },
    { price: 1 },
    { claim: "free" },
    { url: "http://localhost" },
    { audience: "x" },
    { clicks: 0 },
    { ctr: 1 },
    { benchmark: 1 },
    { format: "feed" },
    { day: "2026-02-31" },
    { format: "__proto__" },
    { day: "2026-12-27" },
    { style: 1 },
    { rights: true },
    { email: "private" },
    { format: "post" },
    { experiment: "ctr" },
    { order: 1 },
    { render: true },
    { plan: "x" },
  ])
    assert.equal((await send({ ...b, ...patch })).status, 409);
  assert.equal((await send(b)).status, 429);
  assert.equal(
    db.prepare("SELECT count(*) n FROM editorial_versions").get()!.n,
    0,
  );
});
test("08B • sem estilo consentido não compartilha, direitos e privacidade são obrigatórios", async (t) => {
  const { style, send, save, decide, tool } = lab(t);
  await style(0, false);
  const b = save();
  assert.equal((await send(b)).status, 409);
  assert.ok((await send({ ...b, style: null })).ok);
  const d = decide(b.id);
  for (const patch of [
    {},
    { share: false, rights: false },
    { share: false, privacy: false },
    { share: 1 },
    { rights: "yes" },
  ])
    assert.equal((await send({ ...d, ...patch })).status, 409);
  assert.ok((await send({ ...d, share: false })).ok);
  assert.equal((await tool()).styleDraft, undefined);
});
test("08B • aprovação individual, replay e novo consentimento após edição, versão do estilo ou retirada", async (t) => {
  const { style, send, save, decide, tool, pause, db } = lab(t);
  await style();
  const b = save();
  assert.ok((await send(b)).ok);
  assert.equal((await (await send(b)).json()).replayed, true);
  assert.equal((await send({ ...b, framing: "detail" })).status, 409);
  const first = decide(b.id);
  assert.ok((await send(first)).ok);
  assert.ok((await (await send(first)).json()).replayed);
  for (const actor of [
    "ORION",
    "PIXEL",
    "VISION",
    "ATLAS",
    "NEXUS",
    "TITAN",
    "MERCURY",
    "SENTINEL",
  ]) {
    const v = await tool(actor);
    assert.equal(
      !!v.styleDraft?.proposal,
      ["ORION", "PIXEL", "VISION"].includes(actor),
    );
    assert.equal(v.eligible, false);
    assert.ok(!JSON.stringify(v).includes(b.id));
  }
  const a = save(b.id, 1);
  const race = await Promise.all([send(a), send({ ...a, id: randomUUID() })]);
  assert.equal(race.filter((x) => x.ok).length, 1);
  assert.equal((await tool("PIXEL")).styleDraft, undefined);
  assert.equal((await send(decide(b.id))).status, 409);
  const d = decide(b.id, 2);
  assert.ok((await send(d)).ok);
  assert.ok((await tool()).styleDraft);
  await style(1, true);
  assert.equal((await tool()).styleDraft, undefined);
  assert.equal(
    (await (await send()).json()).list[0].status,
    "Estilo desvinculado",
  );
  pause();
  assert.equal((await send({ ...save(), style: 2 })).status, 409);
  assert.ok((await send(decide(b.id, 2, "revoke"))).ok);
  for (const table of [
    "tasks",
    "ledger",
    "marketing_reviews",
    "source_facts",
    "events",
  ])
    assert.equal(db.prepare("SELECT count(*) n FROM " + table).get()!.n, 0);
});
test("08B • sem retorno a plano antigo se o mais recente foi reprovado, expirou ou perdeu consentimento", async (t) => {
  const { style, send, save, decide, tool, expire } = lab(t);
  await style();
  for (const decision of [
    "approve",
    "reject",
    "approve",
    "revoke",
    "approve",
  ]) {
    const b = save();
    assert.ok((await send(b)).ok);
    assert.equal((await tool()).styleDraft, undefined);
    if (decision === "revoke") assert.ok((await send(decide(b.id))).ok);
    assert.ok((await send(decide(b.id, 1, decision))).ok);
    assert.equal(!!(await tool()).styleDraft, decision === "approve");
  }
  expire();
  assert.equal((await tool()).styleDraft, undefined);
  assert.equal((await (await send()).json()).list[0].status, "Prazo encerrado");
});
test("08B • intervalos contínuos, data BRT e uma variável por plano", () => {
  assert.equal(brDay(Date.parse("2026-12-29T02:59:59Z")), "2026-12-28");
  assert.equal(deadline("2026-12-28"), Date.parse("2026-12-29T03:00Z"));
  const p = {
    format: "vertical",
    focus: "type",
    finish: "fade",
    experiment: "ending",
    framing: "wide",
  } as const;
  assert.deepEqual(
    outline(p).steps.map((x) => x.label),
    ["0–5 s", "5–23 s", "23–30 s"],
  );
  assert.deepEqual(outline(p).pair, ["Dissolver", "Corte direto"]);
  assert.ok(!validPlan({ ...p, format: "story" }));
  assert.equal(outline({ ...p, experiment: "none" }).pair, null);
});

test("11.10 • direção privada aprovada ou vencida nunca comprova demanda para ORION", async (t) => {
  const { style, send, save, decide, tool, expire } = lab(t);
  await style();
  const brief = save();
  assert.ok((await send(brief)).ok);
  assert.ok((await send(decide(brief.id))).ok);
  for (const current of [true, false]) {
    if (!current) expire();
    const evidence = await tool("ORION");
    assert.equal(!!evidence.styleDraft?.proposal, current);
    assert.equal(evidence.eligible, false);
    const task = {
      actor: "ORION",
      mode: "Assistida",
      kind: "evidence:cabos",
      input_policy: "live-v1",
      evidence,
    };
    const answers = gapAnswers(task, evidence)!;
    assert.equal(answers.length, 1);
    assert.match(answers[0], /hipótese privada/);
    assert.ok(supported(task, answers[0], "sem_prova"));
    assert.ok(!supported(task, answers[0], "referencia"));
    assert.ok(!supported(task, "Demanda confirmada.", "sem_prova"));
    assert.ok(
      !supported(
        { ...task, evidence: { ...evidence, validation: { blocked: true } } },
        answers[0],
        "sem_prova",
      ),
    );
  }
});

test("46 · lançamento relativo sem âncora, revogação de estrutura e nenhuma coleta", async (t) => {
  const { style, send, save, decide, expire } = lab(t);
  const get = async () => ((await (await send()).json()) as any).launch;
  const first = await get();
  assert.equal(first.verdict, "NO-GO");
  assert.deepEqual(first.cards, []);
  assert.ok(first.calendar.every((x: any) => x.day === null));
  assert.deepEqual(
    first.calendar.map((x: any) => x.offset),
    [-14, -10, -7, -3, 0, 1, 7],
  );
  assert.equal(first.social || first.tracking || first.render, false);
  assert.ok(first.events.every((x: any) => x.count === null && !x.send));
  assert.ok((await style()).ok);
  const b = save();
  for (const patch of [
    { releaseDate: "2026-12-30" },
    { social: true },
    { approved: true },
    { event: "purchase" },
    { product: "x" },
    { assetRights: true },
  ]) {
    assert.equal((await send({ ...b, ...patch })).status, 409);
  }
  assert.ok((await send(b)).ok);
  assert.equal((await get()).outline, null);
  assert.ok((await send(decide(b.id))).ok);
  assert.equal((await get()).outline.version, 1);
  assert.equal((await get()).releaseDate, null);
  assert.ok((await send(decide(b.id, 1, "revoke"))).ok);
  assert.equal((await get()).outline, null);
  expire();
  assert.equal((await get()).releaseDate, null);
});
