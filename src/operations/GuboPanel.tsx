import { useEffect, useRef, useState } from "react";
import type { Row } from "../core";

export function GuboPanel({ status, api, paused, read }: Row) {
  const [result, setResult] = useState<Row>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setResult(undefined);
    setError("");
  }, [status, paused, read]);
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") {
        generation.current++;
        setResult(undefined);
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), 5 * 60000);
    return () => clearTimeout(timer);
  }, [result]);
  async function consult(scenario: "catalog" | "freight_unavailable") {
    if (
      !status?.configured ||
      paused ||
      read ||
      busy ||
      !confirm(
        "Consultar Gubo em modo teste? Sem pedido, pagamento, carteira, dados de cliente ou alteração de loja; a cotação usa apenas CEP de cenário.",
      )
    )
      return;
    const attempt = ++generation.current;
    setBusy(true);
    setResult(undefined);
    setError("");
    try {
      const value = await api("procedures", {
        op: "guboRead",
        id: crypto.randomUUID(),
        confirmation: "GUBO_SANDBOX_READ_ONCE",
        scenario,
      });
      if (attempt === generation.current) setResult(value);
    } catch {
      if (attempt === generation.current)
        setError(
          "Consulta não confirmada. Confira chave e escopos de teste; sem dados parciais.",
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="guboPanel" aria-label="Gubo sandbox">
      <h2>Gubo · Sandbox</h2>
      <p>
        {status?.configured
          ? "Configuração presente. Modo, escopos e conexão ainda requerem leitura pontual."
          : "Não integrado · leitura de teste desligada ou configuração ausente."}
      </p>
      <small>
        Catálogo da própria marca e preço de referência. Disponibilidade
        anunciada não comprova quantidade ou reserva. Produção, contratação,
        fiscal, pedidos e pagamentos bloqueados · NO-GO.
      </small>
      {status?.configured && (
        <div className="orderReadActions">
          <button
            disabled={busy || read || paused}
            onClick={() => consult("catalog")}
          >
            Consultar catálogo Gubo de teste
          </button>
          <button
            disabled={busy || read || paused}
            onClick={() => consult("freight_unavailable")}
          >
            Testar frete indisponível Gubo
          </button>
          <small>
            Até uma página, três tentativas por dia UTC e intervalo de um
            minuto. Cotação usa somente CEP de cenário documentado, sem
            transportadora real.
          </small>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {result && !paused && !read && (
        <div className="orderPreview">
          <b>Modo teste confirmado nesta consulta · {result.source}</b>
          <small>
            {new Date(result.observedAt).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })}{" "}
            BRT · resultado temporário, não evidência comercial.
          </small>
          <p>
            {result.catalog.rows.length} variantes retornadas nesta página.{" "}
            {result.catalog.more
              ? "Outras páginas não consultadas."
              : "Sem outra página indicada."}
          </p>
          {result.catalog.rows.map((v: Row) => (
            <div className="orderMeta" key={v.standardSku}>
              <b>{v.standardSku}</b>
              <small>
                {v.available
                  ? "Disponibilidade informada"
                  : "Indisponível no catálogo"}{" "}
                · sem quantidade/reserva comprovada.
              </small>
              <p>
                Preço de referência:{" "}
                {v.referenceCents === null
                  ? "N/D"
                  : (v.referenceCents / 100).toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}{" "}
                · não é custo final.
              </p>
            </div>
          ))}
          {result.quote && (
            <p>
              Cotação de cenário: {result.quote.status}. Opções:{" "}
              {result.quote.options ?? "N/D"}. Não é frete comercial.
            </p>
          )}
          <p>
            Sem confirmação de custo entregue, estoque, faturamento, pedido,
            pagamento, expedição ou venda.
          </p>
          <button
            onClick={() => {
              generation.current++;
              setResult(undefined);
            }}
          >
            Ocultar consulta Gubo
          </button>
        </div>
      )}
    </section>
  );
}
