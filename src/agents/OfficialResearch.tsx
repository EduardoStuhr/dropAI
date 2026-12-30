import { Primary } from "./Primary";
import { useEffect, useRef, useState } from "react";
import { Sourcing } from "./Sourcing";
import { Pilot } from "./Pilot";
import type { Row } from "../core";
export function OfficialResearch({ data, act, pause, message, locked }: Row) {
  const { control, pilot, catalog } = data;
  const disabled =
    locked ||
    control.paused ||
    control.scheduled !== false ||
    control.invalidControl ||
    control.level !== 2;
  const busy = useRef(false);
  const [expired, expire] = useState(false);
  useEffect(() => {
    expire(false);
    if (!catalog.until) return;
    const h = setTimeout(
      () => expire(true),
      Math.max(0, catalog.until - Date.now()),
    );
    return () => clearTimeout(h);
  }, [catalog.until]);
  async function read() {
    if (
      disabled ||
      busy.current ||
      !catalog.enabled ||
      !confirm(
        "Conferir a conexão e ler uma página da marca Gubo em produção? Somente com leitura gratuita confirmada. Sem pedido ou carteira.",
      )
    )
      return;
    busy.current = true;
    try {
      await act("officialCatalog", {
        id: crypto.randomUUID(),
        confirmation: "ONE_LIVE_CATALOG_READ",
      });
    } finally {
      busy.current = false;
    }
  }
  const fresh = !expired && catalog.until > Date.now();
  return (
    <div className="hub ac-connect">
      <div className="line">
        <h2>Pesquisa oficial · acesso privado</h2>
        <button
          disabled={control.invalidControl || (control.paused && locked)}
          onClick={pause}
        >
          {control.paused ? "Retomar pesquisa" : "Pausa de emergência"}
        </button>
      </div>
      <p role="status">
        {control.paused ? "Pausado" : "Manual"} · Nível {control.level} · Agenda
        bloqueada · Sem venda ou pagamento
      </p>
      {control.level !== 2 && (
        <p>
          Para consultar, selecione o nível 2 em Configurações e retome a
          pesquisa. Cada consulta requer confirmação.
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <Sourcing data={data.sourcing} act={act} locked={disabled} />
      <Primary data={data.primary} act={act} locked={disabled} />
      <details>
        <summary>Recibo do piloto encerrado · histórico</summary>
        <Pilot status={pilot} locked={true} act={act} />
      </details>
      <section>
        <h3>MERCURY e TITAN · catálogo Gubo em produção</h3>
        <p>
          {catalog.phase === "LIDO" && !fresh ? "EXPIRADO" : catalog.phase} ·
          Somente leitura da marca. Dados de sandbox excluídos.
        </p>
        {catalog.enabled && (
          <button disabled={disabled} onClick={read}>
            Consultar catálogo oficial uma vez
          </button>
        )}
        {fresh && (
          <>
            <p>
              {new Date(catalog.at).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
              })}{" "}
              BRT · {catalog.variants.length} variantes nesta página
              {catalog.more ? " · listagem parcial" : ""}
            </p>
            {catalog.variants.map((v: Row) => (
              <p key={v.sku} style={{ overflowWrap: "anywhere" }}>
                {v.sku} ·{" "}
                {v.available ? "Disponibilidade indicada" : "Indisponível"} ·
                Referência unitária{" "}
                {v.cents === null
                  ? "N/D"
                  : (v.cents / 100).toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}{" "}
                · Shopify DRAFT ·{" "}
                {v.mapping?.until > Date.now()
                  ? "SKU exato · quantidade no retrato " +
                    v.mapping.quantity +
                    " · " +
                    new Date(v.mapping.at).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                    }) +
                    " BRT"
                  : "vínculo ou estoque N/D"}
              </p>
            ))}
          </>
        )}
        <small>
          Quantidade, frete, custo entregue e margem N/D. Sem aprovação
          comercial.
        </small>
      </section>
    </div>
  );
}
