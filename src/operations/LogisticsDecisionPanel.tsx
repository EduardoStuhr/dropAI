import { C7PaymentPanel } from "./C7PaymentPanel";
import { useState } from "react";
import type { Row } from "../core";

const resultText: Record<string, string> = {
  FULFILLMENT_DESLIGADO: "desligado",
};

export function LogisticsDecisionPanel({
  logistics,
  api,
  read,
}: {
  logistics: Row;
  api: (path: string, body?: Row) => Promise<Row>;
  read?: boolean;
}) {
  const [result, setResult] = useState<Row>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const policy = logistics.fulfillment;
  if (!policy) return null;

  async function simulate() {
    setBusy(true);
    setError("");
    try {
      const r = await api("procedures", { op: "logisticsSimulateFulfillment" });
      setResult(r);
    } catch {
      setResult(undefined);
      setError("Simulação de rastreio indisponível.");
    } finally {
      setBusy(false);
    }
  }

  const shown = result;
  return (
    <div aria-label="Envio de rastreio à Shopify">
      <h3>Rastreio e e-mail de envio</h3>
      <p>
        {policy.enabled
          ? "Habilitado no QA. O botão abaixo usa somente uma Shopify simulada."
          : "Desligado neste ambiente."}{" "}
        Quando o C7 informa o rastreio, o sistema cria o fulfillment e pede à
        Shopify o e-mail de envio ao cliente (notifyCustomer=true). Produção
        desligada.{" "}
        {policy.liveConfigured
          ? "Rastreio real registrado pelo titular irá à Shopify real e poderá enviar e-mail ao cliente."
          : "Escrita real de fulfillment desligada até o teste de ponta a ponta. O QA continua com a Shopify simulada."}
      </p>
      {shown && (
        <p role="status">
          {shown.first?.ok
            ? "Simulação: fulfillment " +
              shown.fulfillmentPayload?.trackingInfo?.company +
              " · " +
              shown.fulfillmentPayload?.trackingInfo?.number +
              " · e-mail ao cliente solicitado. "
            : "Simulação recusada: " + String(shown.first?.error ?? shown.error) + ". "}
          {"Fulfillments simulados: " + String(shown.simulatedFulfillments ?? 0) +
            " · produção: " +
            (resultText[shown.production?.error] ?? String(shown.production?.error ?? ""))}
        </p>
      )}
      <button type="button" onClick={simulate} disabled={busy || !!read || !policy.enabled}>
        Simular recebimento de rastreio
      </button>
      {error && <p role="alert">{error}</p>}
      <C7PaymentPanel api={api} read={read} />
    </div>
  );
}
