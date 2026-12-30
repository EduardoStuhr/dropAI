import { useEffect, useRef, useState } from "react";
import type { Row } from "../core";
const labels: Record<string, string> = {
  preview: "Conferir variante",
  quote: "Cotar frete",
  create: "Criar pedido fictício",
  pay: "Confirmar pagamento fictício",
  poll: "Consultar pedido de teste",
};
const areas: Record<string, string> = {
  N: "Norte · Manaus",
  NE: "Nordeste · Recife",
  CO: "Centro-Oeste · Brasília",
  SE: "Sudeste · São Paulo",
  S: "Sul · Curitiba",
};
const money = (v: number | null) =>
  v == null
    ? "N/D"
    : (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (v: number) =>
  new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const stages: Record<string, string> = {
  OK: "Conferido",
  PENDING: "Em curso ou interrompido",
  PENDING_202: "HTTP 202 · resultado não confirmado",
  CONNECTION: "Conexão ou modo",
  SCOPE: "Escopos ou configuração manual",
  CATALOG: "Variante ou referência incompatível",
  QUOTE: "Cotação não validada",
  CREATE: "Criação incerta",
  PAY: "Pagamento incerto",
  ORDER: "Estado não confirmado",
  LOOKUP: "Referência não reconciliada",
  QUOTA: "Limite ou repetição",
  PAUSED: "Pausa ativa",
  SCHEDULED: "Agenda ligada",
  CONFIG: "Configuração",
  CONTROL: "Controle inválido",
  RATE: "Limite do provedor",
};
export function GuboFlowPanel({ flow: f, blocked, api, refresh }: Row) {
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [now, setNow] = useState(Date.now);
  const sending = useRef(false);
  useEffect(() => {
    if (!f.enabled) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [f.enabled]);
  const off = blocked || busy || !f.enabled || f.next > now;
  const usable = f.fresh && f.previewAt + 900000 > now;
  async function run(step: string, region: string | null = null) {
    if (off || sending.current) return;
    const cents =
      step === "pay" ? f.order.total : step === "create" ? f.price : null;
    const detail =
      step === "pay"
        ? "Débito exclusivamente fictício de " +
          money(cents) +
          " na carteira de teste. HTTP 202 exige nova leitura manual."
        : step === "create"
          ? "Uma unidade, referência " +
            money(cents) +
            ". Destino sintético fixo. Nenhum pagamento agora."
          : region
            ? areas[region] +
              ". Apenas cotação de transportadora para CEP público, sem destinatário."
            : "Somente leitura da API de teste.";
    if (!confirm(labels[step] + " na Gubo em modo teste? " + detail)) return;
    sending.current = true;
    setBusy(true);
    setNotice("");
    try {
      await api("procedures", {
        op: "guboFlow",
        step,
        region,
        cents,
        revision: f.revision,
        id: crypto.randomUUID(),
        confirmation: "GUBO_TEST_" + step.toUpperCase() + "_ONCE",
      });
      setNotice("Etapa de teste conferida. Consulte o histórico.");
    } catch {
      setNotice(
        "Resultado não confirmado. Confira o registro antes de continuar. Não repita criação ou pagamento.",
      );
    } finally {
      await refresh();
      setNow(Date.now());
      setBusy(false);
      sending.current = false;
    }
  }
  const pending = f.paymentAttempt && f.order?.state === "aguardando_pagamento";
  return (
    <section className="guboPanel rehearsal" aria-label="Ensaio privado Gubo">
      <h2>Gubo · Ensaio privado</h2>
      <small>
        QA • TESTE • NO-GO · Uma unidade por ensaio. Sem venda, envio ou débito
        real.
      </small>
      {!f.enabled && (
        <p>
          Desligado ou chave de teste separada indisponível. A leitura anterior
          permanece independente.
        </p>
      )}
      {f.enabled && (
        <>
          <p>
            {f.sku} · Referência de catálogo <b>{money(f.price)}</b>{" "}
            {f.previewAt &&
              " · " + date(f.previewAt) + (usable ? "" : " · vencida")}
          </p>
          <small>
            Disponibilidade não comprova quantidade, reserva, custo entregue ou
            margem.
          </small>
          <p role="status">
            {blocked
              ? "Controles bloqueados. Exige titular, fila retomada e agenda desligada."
              : busy
                ? "Verificação manual em curso…"
                : f.next > now
                  ? "Intervalo de segurança até " + date(f.next)
                  : "Cada ação exige confirmação individual."}
          </p>
          {!f.creationAttempted && (
            <button disabled={off} onClick={() => run("preview")}>
              Conferir variante
            </button>
          )}
          <h3>Cotações regionais</h3>
          <small>
            CEPs públicos apenas para cotar. Frete de transportadora no modo
            teste, separado do frete fictício do pedido.
          </small>
          <div className="guboRegions">
            {Object.entries(areas).map(([key, name]) => {
              const q = f.quotes[key];
              return (
                <div key={key}>
                  <b>{name}</b>
                  {q ? (
                    <>
                      <p>
                        {money(q.cents)} · {q.service} · {q.days} dias úteis
                      </p>
                      <small>
                        {q.expires <= now ? "Vencida" : "Validade"} ·{" "}
                        {date(q.expires)}
                      </small>
                    </>
                  ) : (
                    <p>Frete N/D</p>
                  )}
                  {!f.creationAttempted && (
                    <button
                      aria-label={"Cotar frete · " + name}
                      disabled={off || !usable || q?.expires > now}
                      onClick={() => run("quote", key)}
                    >
                      Cotar frete
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <h3>Pedido sintético · único</h3>
          <p>
            Somente cenário reservado de teste. Sem destino de cliente, sem
            comunicação Shopify.
          </p>
          {!f.creationAttempted ? (
            <button
              disabled={off || !usable || !f.create}
              onClick={() => run("create")}
            >
              Criar pedido fictício
            </button>
          ) : (
            <>
              <p>
                Criação já tentada. Estado observado · {f.order?.state ?? "N/D"}{" "}
                {f.order && " · " + date(f.order.at)}
              </p>
              <p>
                Total fictício · {money(f.order?.total)} · Rastreio simulado{" "}
                {f.order?.tracking ? "conferido" : "N/D"}
              </p>
              {pending && (
                <p role="alert">
                  Pagamento tentado. Aguarde confirmação por leitura. Reenvio
                  bloqueado.
                </p>
              )}
              {f.order?.state === "aguardando_pagamento" &&
                !f.paymentAttempt && (
                  <button disabled={off || !f.pay} onClick={() => run("pay")}>
                    Confirmar pagamento fictício · {money(f.order.total)}
                  </button>
                )}
              <button disabled={off} onClick={() => run("poll")}>
                Consultar pedido de teste
              </button>
            </>
          )}
        </>
      )}
      <small>
        Intervalo mínimo de um minuto. Uma tentativa de cotação por região a
        cada dia UTC. Criação e pagamento têm travas permanentes.
      </small>
      <p role="status">{notice}</p>
      <details>
        <summary>Registro técnico · horário de Brasília</summary>
        {!f.log.length && <p>Nenhuma tentativa registrada.</p>}
        {[...f.log].reverse().map((x: Row, i) => (
          <p key={i}>
            {date(x.at)} · {labels[x.step]} ·{" "}
            {stages[x.stage] ?? "Não confirmado"}
          </p>
        ))}
      </details>
    </section>
  );
}
