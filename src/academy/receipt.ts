import { edition, type Actor } from "../agents/skills.ts";
import type { Row } from "../core.ts";

// Project a receipt only. No objective, evidence, IDs or model text reach exercises.
export function recent(tasks: Row[], actor: Actor) {
  for (const task of tasks) {
    if (
      task.actor !== actor ||
      task.state !== "Concluída" ||
      !["Assistida", "Proposta", "Pesquisa"].includes(task.mode) ||
      typeof task.result !== "string"
    )
      continue;
    try {
      const result = JSON.parse(task.result);
      if (
        result.skill?.edition !== edition ||
        result.skill.actor !== actor ||
        !Number.isSafeInteger(result.observedAt) ||
        result.observedAt <= 0 ||
        result.observedAt > Date.now()
      )
        continue;
      if (result.skill.channel === "offline")
        return { mode: task.mode, at: result.observedAt, external: false };
      if (
        result.skill.channel === "qa" &&
        result.origin === "Externo • QA" &&
        task.input_policy === "live-v1" &&
        result.model === task.model &&
        typeof task.model === "string" &&
        Number.isSafeInteger(task.charge) &&
        task.charge >= 0
      )
        return { mode: task.mode, at: result.observedAt, external: true };
    } catch {
      continue;
    }
  }
  return null;
}
