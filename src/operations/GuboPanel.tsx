import { readNotice } from "./read-stage";
import { useEffect, useRef, useState } from "react";
import type { Row } from "../core";

export function GuboPanel({ status, api, paused, read }: Row) {
  const [result, setResult] = useState<Row>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const generation = useRef(0),
    pending = useRef(false);
  const [triage, choose] = useState(false);
  useEffect(() => {
    generation.current++;
    setResult(undefined);
    setError("");
    choose(false);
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
    const until = result.analysis?.until ?? result.observedAt + 300000;
    const timer = setTimeout(
      () => setResult(undefined),
      Math.min(300000, Math.max(0, until - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [result]);
  async function consult(scenario: "catalog" | "freight_unavailable") {
    const inspect = triage && scenario === "catalog";
    if (
      pending.current ||
      !status?.configured ||
      paused ||
      read ||
      busy ||
      !confirm(
        inspect
          ? "Somente com custo e cota confirmados pelo titular. Fazer uma leitura Gubo teste (conexão e uma página) e comparar localmente com o acervo? Sem modelo, frete ou gravação."
          : "Consultar Gubo em modo teste? Sem pedido, pagamento, carteira, dados de cliente ou alteração de loja; a cotação usa apenas CEP de cenário.",
      )
    )
      return;
    pending.current = true;
    const attempt = ++generation.current;
    setBusy(true);
    setResult(undefined);
    setError("");
    try {
      const value = await api("procedures", {
        op: "guboRead",
        id: crypto.randomUUID(),
        confirmation: inspect
          ? "GUBO_CATALOG_TRIAGE_ONCE"
          : "GUBO_SANDBOX_READ_ONCE",
        scenario,
      });
      if (
        inspect &&
        (value?.analysis?.edition !== 1 ||
          value.analysis.until <= Date.now() ||
          value.analysis.commercialEvidence !== false ||
          value.analysis.modelCalls !== 0 ||
          value.analysis.verdict !== "sem_prova")
      )
        throw Error("TRIAGE");
      if (attempt === generation.current) setResult(value);
    } catch (err) {
      if (attempt === generation.current) setError(readNotice(err));
    } finally {
      pending.current = false;
      choose(false);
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
          <label>
            <input
              type="checkbox"
              disabled={busy || read || paused}
              checked={triage}
              onChange={(ev) => choose(ev.target.checked)}
            />{" "}
            Incluir triagem local de variantes · ATLAS, MERCURY e TITAN
          </label>
          <small>
            Opcional na próxima leitura do catálogo, uma triagem por dia UTC.
            Duas requisições Gubo no total, nenhuma de modelo. Verificar
            autorização e tarifa antes de consultar.
          </small>
          <button
            disabled={busy || read || paused}
            onClick={() => consult("catalog")}
          >
            Consultar catálogo Gubo de teste
          </button>
          <button
            disabled={busy || read || paused || triage}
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
          {result.analysis && <VariantFindings value={result.analysis} />}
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

function VariantFindings({ value: v }: Row) {
  return (
    <section aria-label="Triagem privada de variantes">
      <h3>ATLAS · amostra da marca</h3>
      <small>
        {v.channel} · {v.source} · válida até{" "}
        {new Date(v.until).toLocaleString("pt-BR", {
          timeZone: "America/Sao_Paulo",
        })}{" "}
        BRT
      </small>
      <p>
        {v.products} produtos nesta página · {v.available} variantes sinalizadas
        disponíveis. Demanda e origem nacional N/D.
      </p>
      <p>
        Até 20 lotes recentes · {v.retained} válidos e {v.held} retidos. Código
        igual não comprova equivalência.
      </p>
      {!v.variants.length && (
        <p>Nenhuma variante nesta página. Sem conclusão sobre o mercado.</p>
      )}
      {v.variants.map((item: Row) => (
        <details key={item.line}>
          <summary>
            {item.standardSku} · {item.atlas}
          </summary>
          <p>
            ATLAS · fichas com este código no recorte {item.mentions ?? "N/D"}.{" "}
            {item.lastMention &&
              "Última observação em " +
                new Date(item.lastMention).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                }) +
                " BRT."}
          </p>
          <p>
            MERCURY · {item.product} / {item.color} / {item.size} ·{" "}
            {item.mercury}
          </p>
          <p>
            TITAN · {item.titan} Estoque em unidades, frete e custo entregue
            N/D.
          </p>
        </details>
      ))}
      <small>
        Regras locais · sem prova comercial, gravação ou autorização de venda.
      </small>
    </section>
  );
}
