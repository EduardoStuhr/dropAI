// Only linked by test loaders. No actual operator, document or credential.
import type { Grant } from "../src/agents/primary-policy.ts";
const now = Date.now();
export const approved: readonly Grant[] = [
  {
    id: "lab-only",
    origin: "https://laboratorio-exemplo.com.br",
    entity: "Laboratório",
    method: "GET",
    path: "/",
    permission: "AUTOMATED_PUBLIC_READ",
    cost: 0,
    proof: "https://laboratorio-exemplo.com.br/termos",
    reviewed: new Date(now - 60000).toISOString(),
    until: new Date(now + 3600000).toISOString(),
    topics: ["nacionais-pod", "produtos-mesa"],
  },
];
