// Closed technical categories only. Never copy a thrown message into a response.
const labels = {
  REQUEST: "confirmação ou formato",
  CONFIG: "configuração da leitura",
  CONTROL: "controle indisponível ou inválido",
  PAUSED: "pausa global ativa",
  SCHEDULED: "agenda ligada",
  QUOTA: "limite de tentativas ou intervalo",
  INTENT: "intenção já registrada",
  CONNECTION: "conexão ou modo de teste",
  SCOPES: "conferência de escopos",
  TRIAGE: "triagem local ou perfis indisponíveis",
  CATALOG: "catálogo de teste",
  FREIGHT: "cotação de cenário",
  GRANT: "autorização de leitura",
  ORDERS: "leitura de metadados",
} as const;
type Stage = keyof typeof labels;
export const readFailure = (stage: Stage) => ({
  stage,
  error: "Leitura não concluída · " + labels[stage] + ".",
});
export function readNotice(err: unknown) {
  const code = err instanceof Error ? err.message : "";
  return Object.hasOwn(labels, code)
    ? readFailure(code as Stage).error
    : "Leitura não confirmada. Verifique sessão e autorização.";
}

export function manualGuard(
  get: (key: string) => Promise<any>,
  configured: () => boolean,
) {
  let stage: Stage = "REQUEST";
  const guard = async (next: Stage = stage) => {
    stage = "CONFIG";
    if (!configured()) throw Error();
    stage = "CONTROL";
    const c = await get("control");
    if (
      !c ||
      c.invalidControl ||
      typeof c.paused !== "boolean" ||
      typeof c.scheduled !== "boolean"
    )
      throw Error();
    if (c.paused !== false) {
      stage = "PAUSED";
      throw Error();
    }
    if (c.scheduled !== false) {
      stage = "SCHEDULED";
      throw Error();
    }
    stage = next;
  };
  return { guard, failure: () => readFailure(stage) };
}
