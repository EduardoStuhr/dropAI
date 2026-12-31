// Registro versionado dos 10 pacotes de skills e construtor de prompt do DROP-AI.
import type { Actor } from "../../src/agents/skills.ts";
import { KNOWLEDGE_VERSION, selectKnowledge } from "./knowledge.ts";
import type { SkillPack } from "./types.ts";
import { pack as NEXUS } from "./NEXUS/pack.ts";
import { pack as ATLAS } from "./ATLAS/pack.ts";
import { pack as MERCURY } from "./MERCURY/pack.ts";
import { pack as TITAN } from "./TITAN/pack.ts";
import { pack as APOLLO } from "./APOLLO/pack.ts";
import { pack as ORION } from "./ORION/pack.ts";
import { pack as PIXEL } from "./PIXEL/pack.ts";
import { pack as VISION } from "./VISION/pack.ts";
import { pack as IRIS } from "./IRIS/pack.ts";
import { pack as SENTINEL } from "./SENTINEL/pack.ts";

export { KNOWLEDGE_VERSION, knowledgeSlices, selectKnowledge } from "./knowledge.ts";
export type { KnowledgeSlice } from "./knowledge.ts";
export type { SkillExample, SkillPack } from "./types.ts";

export const SKILL_PACK_EDITION = "1.0.0";

export const skillPacks: Readonly<Record<Actor, SkillPack>> = Object.freeze({
  NEXUS,
  ATLAS,
  MERCURY,
  TITAN,
  APOLLO,
  ORION,
  PIXEL,
  VISION,
  IRIS,
  SENTINEL,
});

export function getSkillPack(actor: string): SkillPack {
  if (!Object.hasOwn(skillPacks, actor)) {
    throw new Error("Pacote de skill indisponível para o agente: " + actor);
  }
  return skillPacks[actor as Actor];
}

export interface BuildPromptOptions {
  /** Modo compacto para respeitar tetos estritos de custo em QA (omite exemplos e resume procedimentos). */
  compact?: boolean;
  /** Incluir exemplos few-shot (padrão: true quando compact=false). */
  includeExamples?: boolean;
  /** Número máximo de exemplos few-shot a incluir. */
  maxExamples?: number;
}

export function buildAgentPrompt(
  actor: string,
  options: BuildPromptOptions = {},
): string {
  const pack = getSkillPack(actor);
  const compact = options.compact ?? false;
  const includeExamples = options.includeExamples ?? !compact;
  const maxExamples = options.maxExamples ?? pack.examples.length;

  const knowledge = selectKnowledge(pack.knowledgeSlices);
  const lines: string[] = [
    `Você é ${pack.agent} (${pack.title}) do sistema DROP-AI da loja Store Utilities. [SkillPack v${pack.version} | KB v${KNOWLEDGE_VERSION}]`,
    `PAPEL: ${pack.role}`,
    `LIMITES INVIOLÁVEIS:`,
    ...pack.limits.map((l) => `- ${l}`),
    `CONHECIMENTO DA LOJA:`,
    knowledge,
  ];

  if (!compact) {
    lines.push("PROCEDIMENTOS:");
    lines.push(...pack.procedures);
  }

  lines.push("REGRAS DE DECISÃO E ESCALONAMENTO:");
  lines.push(...pack.decisionRules.map((r) => `- ${r}`));
  lines.push(`FORMATO DE SAÍDA: ${pack.outputFormat}`);

  if (includeExamples && maxExamples > 0) {
    lines.push("EXEMPLOS DE REFERÊNCIA:");
    for (const ex of pack.examples.slice(0, maxExamples)) {
      lines.push(`[Cenário: ${ex.scenario}]`);
      lines.push(`Entrada: ${ex.input}`);
      lines.push(`Resposta esperada: ${ex.output}`);
    }
  }

  return lines.join("\n");
}
