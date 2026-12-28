// Only generated data. No database, network or credentials.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { advance, init, options, report, finished } from "../src/sim/engine.ts";
import { projects, runId, scenarios, limits } from "../src/sim/fixtures.ts";
const dest = process.argv[2];
if (!dest) throw Error("Informe um diretório local novo");
mkdirSync(dest);
const index = [
  "cenario,execucao,eventos,duplicados,recusados,alertas,fila_de_falhas,livres,reservadas,receita_efetiva_centavos,caixa_centavos,resultado_centavos",
];
for (const [i, d] of scenarios.entries()) {
  let s = init(projects[0], runId(i + 1), d.id);
  for (let j = 0; !finished(s) && j < limits.events; j++)
    s = advance(s, options(s)[0], true);
  const out = report(s);
  if (!out.complete || s.cursor !== d.moves.length)
    throw Error("Cenário incompleto");
  writeFileSync(
    join(dest, d.id + ".json"),
    JSON.stringify(out, null, 2) + "\n",
    { flag: "wx" },
  );
  const tally = (status) => s.events.filter((e) => e.status === status).length;
  index.push(
    [
      d.id,
      s.run,
      s.seq,
      tally("Duplicado"),
      tally("Rejeitado"),
      tally("Alerta"),
      s.dead.length,
      s.stock.available,
      s.stock.reserved,
      out.summary.net,
      out.summary.cash,
      out.summary.profit,
    ].join(","),
  );
}
writeFileSync(join(dest, "DEMO-resumo.csv"), index.join("\n") + "\n", {
  flag: "wx",
});
