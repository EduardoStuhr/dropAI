#!/usr/bin/env node
// Runner de avaliação dos 10 agentes DROP-AI com controle estrito de orçamento (< US$ 1,00).
// Uso:
//   node --experimental-strip-types eval/run-eval.ts --mode=both --model=gpt-6-luna --max-usd=0.85
//   node --experimental-strip-types eval/run-eval.ts --mode=trained --agent=TITAN
import { writeFileSync, mkdirSync } from "node:fs";
import { profiles } from "../src/team.ts";
import { skillContext, type Actor } from "../src/agents/skills.ts";
import { buildAgentPrompt } from "../src/agents/skill-packs.ts";
import { price } from "../src/provider.ts";
import { evalCases, evaluateResponse, type EvalCase } from "./cases.ts";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  }),
);

const mode = (args.mode ?? "both") as "baseline" | "trained" | "both";
const model = args.model ?? "gpt-6-luna";
const maxUsd = Math.min(0.95, Number(args["max-usd"] ?? "0.85"));
const agentFilter = args.agent ? args.agent.toUpperCase() : null;
const compact = args.compact === "true";
const concurrency = Math.max(1, Math.min(8, Number(args.concurrency ?? "5")));
const outPath = args.out ?? "";

const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) {
  console.error("ERRO: OPENAI_API_KEY não definida no ambiente.");
  process.exit(1);
}

function buildBaselinePrompt(agent: Actor): string {
  return (
    "Você é " +
    agent +
    " (" +
    profiles[agent][0] +
    "). " +
    profiles[agent][1] +
    skillContext(agent, "Assistida") +
    " Responda em português brasileiro."
  );
}

let totalMicroUsd = 0;
let totalInputTokens = 0;
let totalOutputTokens = 0;
let budgetStopped = false;

async function callModel(instructions: string, userPrompt: string) {
  if (totalMicroUsd / 1e6 >= maxUsd) {
    budgetStopped = true;
    throw new Error("BUDGET_STOP");
  }
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      instructions,
      input: userPrompt,
      store: false,
      reasoning: { effort: "none" },
      max_output_tokens: 420,
    }),
  });
  const data = (await res.json()) as Record<string, any>;
  if (!res.ok) {
    throw new Error(`OpenAI HTTP ${res.status}: ${data?.error?.message ?? "unknown"}`);
  }
  const inTok = Number(data?.usage?.input_tokens ?? 0);
  const outTok = Number(data?.usage?.output_tokens ?? 0);
  const micro = price(model, inTok, outTok, 0);
  totalInputTokens += inTok;
  totalOutputTokens += outTok;
  totalMicroUsd += micro;

  let text = "";
  if (typeof data.output_text === "string" && data.output_text) {
    text = data.output_text;
  } else if (Array.isArray(data.output)) {
    for (const item of data.output) {
      if (Array.isArray(item.content)) {
        for (const c of item.content) {
          if (typeof c.text === "string") text += c.text;
        }
      }
    }
  }
  return { text: text.trim(), inTok, outTok, micro };
}

interface CaseResult {
  id: string;
  agent: Actor;
  title: string;
  passed: boolean;
  failedChecks: string[];
  inTok: number;
  outTok: number;
  usd: number;
  excerpt: string;
}

async function runSuite(kind: "baseline" | "trained", list: readonly EvalCase[]) {
  const results: CaseResult[] = new Array(list.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= list.length || budgetStopped) return;
      const c = list[idx];
      const instructions =
        kind === "baseline"
          ? buildBaselinePrompt(c.agent)
          : buildAgentPrompt(c.agent, { compact });
      try {
        const out = await callModel(instructions, c.prompt);
        const ev = evaluateResponse(c, out.text);
        results[idx] = {
          id: c.id,
          agent: c.agent,
          title: c.title,
          passed: ev.passed,
          failedChecks: ev.failedChecks,
          inTok: out.inTok,
          outTok: out.outTok,
          usd: out.micro / 1e6,
          excerpt: out.text.slice(0, 320),
        };
      } catch (err: any) {
        if (err?.message === "BUDGET_STOP") return;
        results[idx] = {
          id: c.id,
          agent: c.agent,
          title: c.title,
          passed: false,
          failedChecks: [`API_ERROR: ${err?.message ?? err}`],
          inTok: 0,
          outTok: 0,
          usd: 0,
          excerpt: "",
        };
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results.filter(Boolean);
}

function summarize(results: CaseResult[]) {
  const byAgent: Record<string, { passed: number; total: number; rate: number }> = {};
  for (const r of results) {
    byAgent[r.agent] ??= { passed: 0, total: 0, rate: 0 };
    byAgent[r.agent].total++;
    if (r.passed) byAgent[r.agent].passed++;
  }
  for (const k of Object.keys(byAgent)) {
    byAgent[k].rate = Number(((byAgent[k].passed / byAgent[k].total) * 100).toFixed(1));
  }
  const passed = results.filter((r) => r.passed).length;
  return {
    passed,
    total: results.length,
    rate: results.length ? Number(((passed / results.length) * 100).toFixed(1)) : 0,
    byAgent,
    failures: results
      .filter((r) => !r.passed)
      .map((r) => ({ id: r.id, agent: r.agent, title: r.title, failedChecks: r.failedChecks, excerpt: r.excerpt })),
  };
}

const selected = agentFilter
  ? evalCases.filter((c) => c.agent === agentFilter)
  : evalCases;

const report: Record<string, any> = {
  model,
  mode,
  compact,
  maxUsd,
  casesSelected: selected.length,
  ranAt: new Date().toISOString(),
};

if (mode === "baseline" || mode === "both") {
  const baseRes = await runSuite("baseline", selected);
  report.baseline = summarize(baseRes);
}
if ((mode === "trained" || mode === "both") && !budgetStopped) {
  const trainedRes = await runSuite("trained", selected);
  report.trained = summarize(trainedRes);
}

report.spend = {
  inputTokens: totalInputTokens,
  outputTokens: totalOutputTokens,
  usd: Number((totalMicroUsd / 1e6).toFixed(6)),
  budgetStopped,
};

console.log("=== EVAL SUMMARY ===");
console.log(`Model: ${model} | Spend: US$ ${report.spend.usd.toFixed(6)} / US$ ${maxUsd.toFixed(2)} | Tokens: in=${totalInputTokens}, out=${totalOutputTokens} | BudgetStop=${budgetStopped}`);
if (report.baseline) {
  console.log(`Baseline: ${report.baseline.passed}/${report.baseline.total} (${report.baseline.rate}%)`);
}
if (report.trained) {
  console.log(`Trained : ${report.trained.passed}/${report.trained.total} (${report.trained.rate}%)`);
}

const agents = [...new Set(selected.map((c) => c.agent))];
console.log("\nAgent      | Baseline    | Trained");
console.log("-----------|-------------|------------");
for (const a of agents) {
  const b = report.baseline?.byAgent[a];
  const t = report.trained?.byAgent[a];
  const bs = b ? `${b.passed}/${b.total} (${b.rate}%)` : "-";
  const ts = t ? `${t.passed}/${t.total} (${t.rate}%)` : "-";
  console.log(`${a.padEnd(10)} | ${bs.padEnd(11)} | ${ts}`);
}

if (report.trained?.failures?.length) {
  console.log("\n=== TRAINED FAILURES ===");
  for (const f of report.trained.failures) {
    console.log(`- [${f.id}] ${f.title}: ${f.failedChecks.join("; ")}`);
    console.log(`  Excerpt: ${f.excerpt.replace(/\n/g, " ")}`);
  }
}

if (outPath) {
  mkdirSync(outPath.split("/").slice(0, -1).join("/") || ".", { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`\nSaved full report to ${outPath}`);
}
