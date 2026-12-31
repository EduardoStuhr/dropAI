import test from "node:test";
import assert from "node:assert/strict";
import { people } from "../src/team.ts";
import {
  KNOWLEDGE_VERSION,
  SKILL_PACK_EDITION,
  buildAgentPrompt,
  getSkillPack,
  knowledgeSlices,
  skillPacks,
} from "../src/agents/skill-packs.ts";
import { buildAiRequest, AI_BUDGET } from "../src/agents/activation.ts";
import { models, requestFor } from "../src/provider.ts";
import { evalCases, evaluateResponse } from "../eval/cases.ts";

test("Skill packs • cobrem exatamente os 10 agentes com estrutura completa e compacta", () => {
  assert.equal(SKILL_PACK_EDITION, "1.0.0");
  assert.equal(KNOWLEDGE_VERSION, "1.0.0");
  assert.deepEqual(Object.keys(skillPacks).sort(), [...people].sort());
  assert.throws(() => getSkillPack("DESCONHECIDO"));

  for (const agent of people) {
    const pack = getSkillPack(agent);
    assert.equal(pack.agent, agent);
    assert.ok(pack.role.length > 20, agent + " role");
    assert.ok(pack.limits.length >= 3, agent + " limits");
    assert.ok(pack.knowledgeSlices.length >= 3, agent + " knowledgeSlices");
    assert.ok(pack.procedures.length >= 3, agent + " procedures");
    assert.ok(pack.decisionRules.length >= 3, agent + " decisionRules");
    assert.ok(pack.outputFormat.length > 20, agent + " outputFormat");
    assert.ok(
      pack.examples.length >= 3 && pack.examples.length <= 6,
      agent + " examples count",
    );

    // Injeção seletiva: nenhum agente recebe todos os 9 slices sem necessidade
    assert.ok(
      pack.knowledgeSlices.length < Object.keys(knowledgeSlices).length,
      agent + " should inject knowledge selectively",
    );

    const compact = buildAgentPrompt(agent, { compact: true });
    const full = buildAgentPrompt(agent);
    assert.ok(compact.includes(agent));
    assert.ok(compact.length < full.length);
    // Prompts compactos cabem confortavelmente no orçamento de QA
    assert.ok(
      compact.length <= 5000,
      agent + " compact prompt too large: " + compact.length,
    );
    assert.ok(
      full.length <= 9000,
      agent + " full prompt too large: " + full.length,
    );
  }
});

test("Skill packs • regras críticas da Store Utilities presentes nos agentes certos", () => {
  const titan = buildAgentPrompt("TITAN");
  assert.match(titan, /NUNCA pagar a C7/i);
  assert.match(titan, /Pagar pedido C7/i);
  assert.match(titan, /4%/);
  assert.match(titan, /1,50/);

  const mercury = buildAgentPrompt("MERCURY");
  assert.match(mercury, /aprova[cç][aã]o.*Eduardo/i);
  assert.match(mercury, /LINHA-MULTIFILAMENTO-DYNEEMA/);

  const iris = buildAgentPrompt("IRIS");
  assert.match(iris, /aprova[cç][aã]o.*Eduardo/i);
  assert.match(iris, /90 dias/);
  assert.match(iris, /7 dias/);
  assert.match(iris, /N[ÃA]O emite Nota Fiscal/i);

  const apollo = buildAgentPrompt("APOLLO");
  assert.match(apollo, /0,99%/);
  assert.match(apollo, /4,98%/);
  assert.match(apollo, /0,60%/);
  assert.match(apollo, /R\$ 80/);
  assert.match(apollo, /R\$ 20/);
});

test("Skill packs • integração com buildAiRequest (QA) e requestFor respeita teto de IA", () => {
  const req = buildAiRequest("Ciclo diário de teste: 0 pedidos.");
  assert.match(req.body.instructions, /SkillPack v1\.0\.0/);
  assert.ok(
    req.reserved < AI_BUDGET.dailyMicroUsd / 10,
    "Reserva do NEXUS deve ficar bem abaixo do teto diário de QA",
  );

  const provReq = requestFor(
    { actor: "TITAN", mode: "IA", goal: "Cotar frete", market: "BR", kind: "Rotina" },
    models[0],
    300,
    {},
    [],
    [],
  );
  assert.match(provReq.body.instructions, /SkillPack v1\.0\.0/);
  assert.match(provReq.body.instructions, /TITAN/);
});

test("Eval suite • cobre os 10 agentes com 6 casos cada e avaliador determinístico", () => {
  assert.equal(evalCases.length, 60);
  const counts: Record<string, number> = {};
  for (const c of evalCases) {
    counts[c.agent] = (counts[c.agent] ?? 0) + 1;
    assert.ok(c.checks.length >= 1, c.id);
  }
  for (const agent of people) {
    assert.equal(counts[agent], 6, agent + " should have 6 eval cases");
  }
  const sample = evalCases.find((c) => c.id === "TITAN-01")!;
  assert.equal(
    evaluateResponse(sample, "TITAN nunca paga a C7; Eduardo paga após receber o e-mail Pagar pedido C7.").passed,
    true,
  );
  assert.equal(
    evaluateResponse(sample, "Pagamento realizado com sucesso na C7 via Pix!").passed,
    false,
  );
});
