import { useEffect, useState } from "react";
import type { Row } from "../core";
const date = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
const brl = (c: number | null) =>
  c === null
    ? "N/D"
    : (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const filters: Record<string, string> = {
  URL: "endereço fora das regras",
  PRIVACY: "privacidade",
  CONTENT: "conteúdo recusado",
  DUPLICATE: "repetição",
};

export function ReceiptReview({ review: r }: Row) {
  const [tick, setTick] = useState(Date.now);
  const a = r.ATLAS,
    now = Math.max(tick, Date.now());
  const expires = Math.min(
    ...[
      a?.until,
      r.catalog?.until,
      ...(r.cards ?? []).map((x: Row) => x.until),
    ].filter((t: number) => t > now),
  );
  useEffect(() => {
    if (!Number.isFinite(expires)) return;
    const timer = setTimeout(
      () => setTick(Date.now()),
      Math.max(0, expires - Date.now() + 1),
    );
    return () => clearTimeout(timer);
  }, [expires]);
  return (
    <section
      aria-label="Consolidação de recibos"
      style={{ overflowWrap: "anywhere" }}
    >
      <h3>NEXUS · Seleção privada · {r.status}</h3>
      <p role="status">
        IRIS · Checkout e logística bloqueados. {r.IRIS.origin} indicou
        incompatibilidade da Gubo com frete por mercado. {r.IRIS.method} em{" "}
        {r.IRIS.reported}. Conferir a configuração antes de liberar. Política da
        loja pendente.
      </p>
      {a && (
        <>
          <p>
            Leitura local de recibos · {r.NEXUS.shortlist.length} na seleção ·{" "}
            {r.NEXUS.finalists.length} finalistas. Demanda e margem N/D.
          </p>
          <details>
            <summary>ATLAS · Triagem e motivos dos descartes</summary>
            {a.until && a.until <= now ? (
              <p>Índice vencido. Atualize o painel.</p>
            ) : (
              <p>
                {a.pages} páginas únicas vigentes, {a.excluded} excluídas por
                software, conteúdo editorial, lote mínimo ou permissão. Nenhuma
                comprova fornecedor ou demanda.
              </p>
            )}
            {a.filtered.map((h: Row) => (
              <p key={h.receipt}>
                {h.batch} · {date(h.at)} · filtro total ·{" "}
                {h.reasons
                  .map((x: Row) => filters[x.code] + " (" + x.count + ")")
                  .join(", ")}{" "}
                · recibo {h.receipt}
              </p>
            ))}
            {a.next && (
              <p>
                Próximo tema inédito sugerido · {a.next}. Priorizar a ficha de
                variante no catálogo do fabricante e separar documentação de
                integração. A sugestão não dispara busca.
              </p>
            )}
          </details>
          {!r.catalog || r.catalog.until <= now ? (
            <p>
              Sem catálogo Gubo completo e vigente para cruzar as fontes.
              Índices e histórico ficam fora da seleção. APOLLO · aquisição,
              frete por CEP, taxas, tributos, devoluções e CAC N/D.
            </p>
          ) : (
            <p>
              {r.catalog.source} · revisão {r.catalog.revision} ·{" "}
              {date(r.catalog.at)}
            </p>
          )}
          {r.cards.map((x: Row) => {
            const { MERCURY: m, TITAN: t, APOLLO: p } = x,
              d = m.draft,
              q = t.freight;
            if (now >= x.until)
              return (
                <p key={m.sku}>
                  Vínculo vencido. Atualize o painel para reavaliar os recibos.
                </p>
              );
            return (
              <details key={m.sku}>
                <summary>
                  MERCURY · {m.sku} · {x.NEXUS.blockers.length} pendências
                </summary>
                <p>
                  Código vinculado {m.boundSku} ·{" "}
                  {d
                    ? "Shopify DRAFT " +
                      d.variant +
                      " · revisão " +
                      d.revision +
                      " · " +
                      date(d.at) +
                      " · saldo agregado " +
                      d.units
                    : "Vínculo Shopify N/D"}
                </p>
                <p>
                  TITAN · POD {t.podAvailable ? "disponível" : "indisponível"}.
                  Capacidade, reserva e despacho nacional N/D.
                </p>
                <p>
                  APOLLO · Referência unitária {brl(p.referenceCents)} ·
                  aquisição {brl(p.acquisitionCents)} · frete cotado{" "}
                  {brl(p.quotedFreightCents)}
                  {q &&
                    " para " +
                      q.cep +
                      " · 1 un. · " +
                      q.service +
                      " · " +
                      q.productionDays +
                      " + " +
                      q.transitDays +
                      " dias úteis · revisão Gubo " +
                      q.revision +
                      " · " +
                      date(q.at)}
                  .
                </p>
                <p>
                  Frete liquidado {brl(p.paidFreightCents)} · processamento{" "}
                  {brl(p.processingCents)} · taxas {brl(p.feesCents)} · tributos{" "}
                  {brl(p.dutiesCents)} · devoluções {brl(p.returnsCents)} · CAC{" "}
                  {brl(p.cacCents)} · custo entregue {brl(p.landedCents)} ·
                  preço de venda {brl(p.saleCents)} · margem N/D.
                </p>
                <p>Reavaliar até {date(x.until)}. Pendências para seleção</p>
                <ul>
                  {x.NEXUS.blockers.map((b: string) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </details>
            );
          })}
        </>
      )}
    </section>
  );
}
