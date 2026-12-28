import { profiles } from "../team.ts";
import { audit, consulted, references } from "./audit.ts";
import { assumptions, forecast } from "./finance.ts";
import { experiment, scenes, strategies, type Campaign } from "./plan.ts";
export function briefs(x: Campaign) {
  const inspection = audit(x);
  const entries: [string, string, unknown][] = [
    ["ATLAS", "Referências documentais • " + consulted, references],
    [
      "ORION",
      x.channel + " • " + x.format + " • dia " + x.day,
      { strategy: strategies[x.brand], campaign: x, ab: experiment(x) },
    ],
    [
      "PIXEL",
      x.asset + " • " + x.title,
      {
        credit: x.credit,
        caption: x.caption,
        cta: x.cta,
        disclosure: x.disclosure,
      },
    ],
    ["VISION", x.script + " • " + scenes(x)[3].end + " s", scenes(x)],
    [
      "APOLLO",
      "Cenário base sintético • sem verba real",
      forecast(x.budget, assumptions(1)),
    ],
    ["SENTINEL", inspection.classification, inspection],
    [
      "NEXUS",
      "Revisar rascunho • veiculação bloqueada",
      { pending: x.pending, blockers: inspection.blockers, canPublish: false },
    ],
  ];
  return entries.map(([actor, answer, output], i) => ({
    actor,
    profile: profiles[actor][0],
    answer,
    output,
    provenance: {
      campaign: x.id,
      revision: x.version,
      mode: "Simulação local",
      upstream: entries.slice(0, i).map(([a]) => a),
    },
  }));
}
