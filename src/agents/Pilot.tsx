import { useEffect, useState, useRef } from "react";
import type { Row } from "../core";
const when = (t: number) =>
  new Date(t).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
export function Pilot({ status: p, locked, act }: Row) {
  const [expired, setExpired] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    setExpired(false);
    if (!p?.until) return;
    const timer = setTimeout(
      () => setExpired(true),
      Math.max(0, p.until - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [p?.until]);
  if (!p) return null;
  const fresh = !expired && p.until > Date.now();
  async function run() {
    if (locked || !p.enabled || busy.current) return;
    if (
      !confirm(
        "Confirmo Researcher com PAYG desligado, sem cartão e crédito gratuito disponível. Autorizar uma única busca Basic sobre fornecedores sob demanda no Brasil? Sem IA, repetição ou compra.",
      )
    )
      return;
    busy.current = true;
    try {
      await act("tavilyBasic", {
        id: crypto.randomUUID(),
        confirmation: "ONE_BASIC_FREE_ONLY",
      });
    } finally {
      busy.current = false;
    }
  }
  return (
    <section aria-label="Pesquisa compartilhada">
      <h3>ATLAS · descoberta nacional</h3>
      <p>
        Tavily Researcher · Basic · uma tentativa compartilhada · sem inferência
      </p>
      <p role="status">
        {p.phase === "CONCLUIDO" && !fresh
          ? "Validade encerrada. Atualize a leitura local."
          : p.phase}
        {p.at && (
          <>
            {" "}
            · {when(p.at)} BRT · reserva de 1 crédito · uso {p.credits ?? "N/D"}
          </>
        )}
      </p>
      {p.request_id && (
        <small style={{ overflowWrap: "anywhere" }}>
          Recibo {p.request_id}
        </small>
      )}
      {!p.at && !p.configured && (
        <small>
          Exige configuração QA e conferência recente do plano, crédito e
          cobrança.
        </small>
      )}
      {p.enabled && (
        <button disabled={locked} onClick={run}>
          Autorizar uma busca gratuita · 1 crédito
        </button>
      )}
      {p.at && p.phase !== "CONCLUIDO" && (
        <p>Sem nova tentativa. Conferir recibo e consumo no provedor.</p>
      )}
      {fresh && (
        <>
          <p>
            {p.received} resultados · {p.results.length} domínios distintos
            aceitos no recorte. Válido até {when(p.until)} BRT.
          </p>
          {p.results.map((r: Row) => (
            <details key={r.host}>
              <summary style={{ overflowWrap: "anywhere" }}>
                {r.rank} · {r.host}
              </summary>
              <p>
                ATLAS · {r.ATLAS.mentions} fichas citam o domínio.{" "}
                {r.ATLAS.productionMention
                  ? "Menção a produção sob demanda."
                  : "Produção N/D."}
              </p>
              <p>
                MERCURY ·{" "}
                {r.MERCURY.catalogMention
                  ? "Menção a catálogo."
                  : "Catálogo N/D."}{" "}
                Códigos citados sem conflito no domínio {r.MERCURY.relatedCodes}
                . Identidade pendente.
              </p>
              <p>
                TITAN · menção a entrega{" "}
                {r.TITAN.deliveryMention ? "sim" : "N/D"} · troca{" "}
                {r.TITAN.returnsMention ? "sim" : "N/D"}. Origem, saldo, cotação
                e política sem validação.
              </p>
              <p>APOLLO · aquisição e margem N/D. SENTINEL · sem prova.</p>
              <p>NEXUS · {r.NEXUS.next}. Fora da seleção.</p>
            </details>
          ))}
        </>
      )}
      <small>
        Triagem por regras locais. Menções do índice não comprovam fornecimento.
        Nenhuma aprovação, escrita comercial ou nova consulta automática.
      </small>
    </section>
  );
}
