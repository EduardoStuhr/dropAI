// Review of one catalog snapshot; no reservation, Shopify mutation, checkout
// verification, supplier stock data or permission to release sales.
export const stockWindow = 15 * 60 * 1000;
export function stockGate(
  observation: {
    at: unknown;
    tracked: unknown;
    quantity: unknown;
    policy: unknown;
    pendingChanges: unknown;
  } | null,
  now = Date.now(),
) {
  const reasons: string[] = [];
  const fresh =
    !!observation &&
    typeof observation.at === "number" &&
    Number.isSafeInteger(observation.at) &&
    observation.at > 0 &&
    observation.at <= now &&
    observation.at > now - stockWindow;
  if (!fresh) reasons.push("Retrato de estoque ausente ou vencido (15 min).");
  if (observation?.pendingChanges !== false)
    reasons.push(
      "Mudanças de catálogo não conciliadas ou estado desconhecido.",
    );
  if (observation?.tracked !== true)
    reasons.push("Rastreamento de estoque não confirmado.");
  if (observation?.policy !== "DENY")
    reasons.push(
      observation?.policy === "CONTINUE"
        ? "Política permite venda sem saldo; bloquear encaminhamento."
        : "Política de venda sem saldo não observada.",
    );
  const q = observation?.quantity;
  if (typeof q !== "number" || !Number.isSafeInteger(q))
    reasons.push("Saldo Shopify não confirmado.");
  else if (q <= 0) reasons.push("Saldo Shopify não positivo.");
  const freshConfig = reasons.length === 0;
  return {
    assessment: freshConfig
      ? "CONFIGURAÇÃO OBSERVADA · REVISÃO NECESSÁRIA"
      : "ALERTA · REVISÃO DE ESTOQUE",
    reasons,
    configurationObserved: freshConfig,
    at: fresh ? observation!.at : null,
    validUntil: fresh ? Number(observation!.at) + stockWindow : null,
    responsible: "MERCURY · TITAN · SENTINEL · titular",
    next: freshConfig
      ? "Conferir reserva atual no fornecedor e destino; validar regra da loja em teste conjunto."
      : "Interromper encaminhamento; titular confere saldo e política no Admin, depois atualizar retrato.",
    supplierStockVerified: false,
    reservationVerified: false,
    checkoutVerified: false,
    blocked: true,
    release: false,
    verdict: "NO-GO",
  };
}
