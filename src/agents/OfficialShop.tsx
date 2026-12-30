import { useEffect, useRef, useState } from "react";
import type { Row } from "../core";

const date = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
export function OfficialShop({ shop: s, locked, act }: Row) {
  const busy = useRef(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!s.until || s.until <= Date.now()) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      s.until - Date.now() + 1,
    );
    return () => clearTimeout(timer);
  }, [s.until]);
  const current = s.totals && s.until > Math.max(now, Date.now());
  async function read() {
    if (
      locked ||
      !s.enabled ||
      busy.current ||
      !confirm(
        "Autoriza uma leitura de ap0ph9-tw.myshopify.com? Uma autenticação, uma conferência de escopos e uma consulta de até 20 variantes em 5 locais. Sem repetição ou escrita.",
      )
    )
      return;
    busy.current = true;
    try {
      await act("shopSnapshot", {
        id: crypto.randomUUID(),
        revision: s.revision,
        confirmation: "ONE_OFFICIAL_STOCK_SNAPSHOT",
      });
    } finally {
      busy.current = false;
    }
  }
  return (
    <section style={{ overflowWrap: "anywhere" }}>
      <h3>MERCURY · Shopify oficial</h3>
      <p role="status">
        {s.gate ? "Leitura manual" : "Leitura bloqueada"} ·{" "}
        {s.totals && !current ? "EXPIRADO" : s.phase} · Revisão {s.revision}
        {s.at && " · " + date(s.at)}
        {s.points && " · " + s.points + " pontos GraphQL"}
      </p>
      {s.enabled ? (
        <button disabled={locked} onClick={read}>
          Consultar estoque Shopify uma vez
        </button>
      ) : (
        s.gate && (
          <p>
            Confira pausa, limites e revisão. Atualize o painel antes de
            autorizar.
          </p>
        )
      )}
      <p>
        Até quatro leituras em 24 h, com intervalo mínimo de 15 min. Sem
        atualização automática.{" "}
        {s.gate && "Ainda disponíveis nesta janela — " + s.remaining + "."}
        {s.next > Date.now() && " Intervalo mínimo até " + date(s.next) + "."}
      </p>
      {current ? (
        <>
          <p>
            {s.totals.products} produtos · {s.totals.variants} variantes ·{" "}
            {s.totals.locations} locais · {s.totals.levels} níveis. Vigente até{" "}
            {date(s.until)}.
          </p>
          {s.scopesVerified && (
            <small>
              Escopos no retrato · read_products, read_inventory, read_locations
            </small>
          )}
          <details>
            <summary>
              Estoque por local · {s.drafts.length} variantes DRAFT
            </summary>
            {s.drafts.map((v: Row) => (
              <div key={v.variant}>
                <strong>Variante {v.variant}</strong>
                {!v.tracked || !v.locations.length ? (
                  <p>Quantidade N/D</p>
                ) : (
                  v.locations.map((l: Row) => (
                    <p key={l.location}>
                      Local {l.location} · {l.active ? "ativo" : "inativo"} ·
                      disponível {l.available ?? "N/D"} · comprometido{" "}
                      {l.committed ?? "N/D"}
                      {l.updatedAt && " · " + date(l.updatedAt)}
                    </p>
                  ))
                )}
              </div>
            ))}
          </details>
        </>
      ) : (
        <p>Catálogo e estoque N/D · sem retrato completo vigente.</p>
      )}
      <small>
        Saldo registrado na Shopify. A disponibilidade POD da Gubo não confirma
        quantidade física. Confira o vínculo no catálogo do fornecedor.
      </small>
    </section>
  );
}
