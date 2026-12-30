import { useEffect, useState, useRef } from "react";
import type { Row } from "../core";
const when = (v: number) =>
  new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
export function Primary({ data: d, act, locked }: Row) {
  const busy = useRef(false);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!d?.until) return;
    const timeout = setTimeout(
      () => tick(Date.now()),
      Math.max(0, d.until - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [d?.until]);
  if (!d) return null;
  const current = d.until > Math.max(now, Date.now()),
    r = current && d.review,
    a = r?.MERCURY?.listing;
  async function check() {
    if (
      busy.current ||
      locked ||
      !d.enabled ||
      Date.now() >= d.until ||
      !confirm(
        "Confirma que os termos permitem leitura automatizada gratuita e não há catálogo oficial autorizado mais adequado? Uma tentativa para " +
          d.url +
          " (posição " +
          d.rank +
          ", recibo " +
          d.receipt +
          "), com robots.txt e uma página pública. Na dúvida, cancele.",
      )
    )
      return;
    busy.current = true;
    try {
      await act("primaryRead", {
        id: crypto.randomUUID(),
        receipt: d.receipt,
        rank: d.rank,
        confirmation: "ONE_PUBLIC_PRIMARY_PERMITTED_ZERO_COST",
      });
    } finally {
      busy.current = false;
    }
  }
  return (
    <section style={{ overflowWrap: "anywhere" }}>
      <h3>Verificação de fonte primária</h3>
      <p role="status">
        {d.until && !current ? "EXPIRADO" : d.phase} · Fornecimento sem prova.
        Artigos e listas ficam fora da seleção.
      </p>
      {current && (
        <>
          <p>
            ATLAS · {d.entity} · candidata {d.url} · posição {d.rank} · recibo{" "}
            {d.receipt} · {when(d.at)} · validade até {when(d.until)} ·{" "}
            {d.excluded} outras fontes fora do escopo.
          </p>
          {d.enabled && (
            <button disabled={locked} onClick={check}>
              Verificar página uma vez
            </button>
          )}
          {r && (
            <>
              <p>
                Leitura pública em {when(d.observed)} · Menções no documento:{" "}
                {r.mentions.join(", ") || "N/D"}. Declarações sem validação
                independente.
              </p>
              <p>
                SENTINEL · Identidade declarada{" "}
                {r.SENTINEL.identityDeclared ? "DropDrop" : "N/D"} · CNPJ com
                dígitos válidos {r.SENTINEL.cnpj ?? "N/D"} · Cadastro N/D.{" "}
                {r.SENTINEL.ambiguous && "Dados ambíguos."}
              </p>
              <p>
                MERCURY · SKU {a?.sku ?? "N/D"} · Preço anunciado{" "}
                {a
                  ? (a.cents / 100).toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })
                  : "N/D"}{" "}
                · Disponibilidade declarada{" "}
                {a?.availability === "InStock"
                  ? "sim"
                  : a?.availability === "OutOfStock"
                    ? "não"
                    : "N/D"}
                .
              </p>
              <p>
                TITAN · Despacho nacional, quantidade, frete por CEP e prazo
                N/D. IRIS · Política confirmada N/D.
              </p>
              <p>
                APOLLO · Aquisição, custo entregue, comparação e margem N/D.
                NEXUS · {r.NEXUS.next}. Fora da seleção.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
