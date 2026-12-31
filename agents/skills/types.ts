import type { KnowledgeSlice } from "./knowledge.ts";
import type { Actor } from "../../src/agents/skills.ts";

export interface SkillExample {
  readonly scenario: string;
  readonly input: string;
  readonly output: string;
}

export interface SkillPack {
  readonly agent: Actor;
  readonly version: string;
  readonly title: string;
  readonly role: string;
  readonly limits: readonly string[];
  readonly knowledgeSlices: readonly KnowledgeSlice[];
  readonly procedures: readonly string[];
  readonly decisionRules: readonly string[];
  readonly outputFormat: string;
  readonly examples: readonly SkillExample[];
}
