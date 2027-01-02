import { useEffect, useState } from "react";
import type { Row } from "../core";

const labels: Record<string, string> = {
  aguardando_pagamento_titular: "Aguardando seu pagamento",
  pago_pelo_titular: "Pagamento registrado · aguardando rastreio",
  rastreio_registrado: "Rastreio registrado",
};

export function C7PaymentPanel({
  api,
  read,
  production,
}: {
  api: (path: string, body?: Row) => Promise<Row>;
  read?: boolean;
  production?: boolean;
}) {
  const [data, setData] = useState<Row>();
  const [preview, setPreview] = useState<Row>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [forms, setForms] = useState<Record<string, { c7Order: string; trackingCode: string }>>({});

  async function refresh() {
    try {
      setData(await api("procedures", { op: "c7PaymentList" }));
    } catch {
      setMessage("Lista de pedidos C7 indisponível.");
    }
  }
  useEffect(() => {
    refresh();
  }, []);

  async function run(body: Row) {
    setBusy(true);
    setMessage("");
    try {
      const r = await api("procedures", body);
      if (body.op === "c7PaymentPreview") setPreview(r);
      else if (r?.ok === false) setMessage(String(r.error ?? "Não foi possível concluir."));
      else if (r?.next) setMessage(String(r.next));
      else setMessage("E-mail colocado na caixa de saída: " + String(r?.record?.emailStatus ?? ""));
      await refresh();
    } catch {
      setMessage("Não foi possível concluir. Atualize e confira o pedido.");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div aria-label="Pagamento de pedidos C7 pelo titular">
      <h3>Pagar pedido C7 · pagamento feito por você</h3>
      <p>
        O TITAN nunca paga o C7. Cada pedido que precisa ser comprado gera um
        e-mail para eduardostuhr22@gmail.com na caixa de saída dos agentes.
      </p>
      {!production && (
        <>
          <button type="button" disabled={busy} onClick={() => run({ op: "c7PaymentPreview" })}>
            Ver exemplo de e-mail
          </button>{" "}
          <button
            type="button"
            disabled={busy || !!read}
            onClick={() => run({ op: "c7PaymentEmail", sample: true })}
          >
            Guardar exemplo na caixa de saída (sem enviar)
          </button>
        </>
      )}
      {production && (
        <p>
          Pedidos pagos reais entram sozinhos pelo polling. Marque o pagamento e
          o rastreio aqui. A escrita na Shopify só ocorre com a flag de
          fulfillment e o sistema despausado.
        </p>
      )}
      {preview?.body && (
        <div>
          <b>{preview.subject}</b>
          <pre style={{ whiteSpace: "pre-wrap" }}>{preview.body}</pre>
        </div>
      )}
      {Array.isArray(data?.requests) &&
        data.requests.map((r: Row) => {
          const form = forms[r.shopOrder] ?? { c7Order: "", trackingCode: "" };
          const set = (k: "c7Order" | "trackingCode", v: string) =>
            setForms({ ...forms, [r.shopOrder]: { ...form, [k]: v } });
          return (
            <div key={r.shopOrder}>
              <b>
                {r.shopOrder} · {labels[r.status] ?? r.status}
              </b>
              <small>
                Total R$ {(Number(r.totalCents) / 100).toFixed(2).replace(".", ",")} ·{" "}
                {r.carrier} · postar até {String(r.deadline).split("-").reverse().join("/")} ·
                e-mail: {r.outboxStatus ?? r.emailStatus ?? "N/D"}
              </small>
              {r.status !== "rastreio_registrado" && (
                <div>
                  <input
                    aria-label={"Pedido C7 de " + r.shopOrder}
                    placeholder="Pedido C7 (opcional)"
                    value={form.c7Order}
                    onChange={(ev) => set("c7Order", ev.target.value)}
                  />
                  <input
                    aria-label={"Rastreio de " + r.shopOrder}
                    placeholder="Código de rastreio (opcional)"
                    value={form.trackingCode}
                    onChange={(ev) => set("trackingCode", ev.target.value)}
                  />
                  <button
                    type="button"
                    disabled={busy || !!read}
                    onClick={() =>
                      run({
                        op: "c7PaymentPaid",
                        shopOrder: r.shopOrder,
                        by: "TITULAR",
                        ...(form.c7Order ? { c7Order: form.c7Order } : {}),
                        ...(form.trackingCode ? { trackingCode: form.trackingCode } : {}),
                      })
                    }
                  >
                    {r.status === "aguardando_pagamento_titular"
                      ? "Registrar pagamento feito por mim"
                      : "Registrar rastreio"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
