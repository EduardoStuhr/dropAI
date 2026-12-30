import { useEffect, useRef, useState } from "react";
import type { Row } from "../core";
const when = (v: number) =>
  new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const triage = {
  REVISAR_API:
    "Menção de API ou documentação · validar titularidade, escopo, custo e permissão",
  REVISAR_CATALOGO:
    "Indício de catálogo · conferir origem e direito de leitura",
  SEM_VINCULO: "Origem e autorização pendentes",
  NO_GO_SOFTWARE:
    "NO-GO · sinal de software, ERP ou SaaS. Excluído como fornecedor.",
  REFERENCIA_EDITORIAL:
    "Possível lista ou artigo · fora da seleção de fornecedores",
  NO_GO_CUSTO_PERMISSAO:
    "NO-GO · acesso contratado e automação sem permissão comprovada. Leitura bloqueada.",
  BLOQUEADO_LOTE_MINIMO: "Personalização bloqueada pelo lote mínimo.",
};
const disposition = (s: Row) => s.triage as keyof typeof triage;
function Source({ source: s }: { source: Row }) {
  const { evidence: v, ATLAS: a, MERCURY: m, TITAN: t, IRIS: i } = s;
  const mentions = [
    a.catalogMention && "catálogo",
    a.productionMention && "sob demanda",
    a.nationalMention && "origem nacional",
    t.stockMention && "estoque",
    t.deliveryMention && "envio",
    t.slaMention && "prazo",
    i.returnsMention && "troca",
    s.APOLLO.priceMention && "preço",
  ].filter(Boolean);
  return (
    <li style={{ overflowWrap: "anywhere" }}>
      <b>
        {v.rank} · {v.url}
      </b>
      <p>{triage[disposition(s)]}</p>
      {s.observation && (
        <p>
          <strong>
            {s.observation.scope} · mínimo de {s.observation.units} unidades{" "}
            {s.observation.basis}.
          </strong>{" "}
          {s.observation.method} em {s.observation.date} ·{" "}
          <a href={s.observation.url} target="_blank" rel="noopener noreferrer">
            {s.observation.url}
          </a>
          <br />
          NEXUS · {s.NEXUS.status} · {s.NEXUS.reason}. Fornecimento unitário e
          envio direto sem prova. Outros produtos não foram avaliados.
          Integração não homologada.
        </p>
      )}
      <p>
        ATLAS · {v.method} · {when(v.at)} BRT. Menções no índice:{" "}
        {mentions.join(", ") || "N/D"}.
      </p>
      <p>
        MERCURY · SKU literal {m.indexedSku ?? "N/D"} · Preço indexado{" "}
        {m.indexedPriceCents === null
          ? "N/D"
          : (m.indexedPriceCents / 100).toLocaleString("pt-BR", {
              style: "currency",
              currency: "BRL",
            })}
      </p>
      <p>
        TITAN · Fornecimento, origem, estoque, frete e prazo N/D. IRIS ·
        Política de devolução N/D.
      </p>
      <p>
        APOLLO · Aquisição, custo entregue e margem N/D. SENTINEL · Sem prova.
        NEXUS · {s.NEXUS.next}. Fora da seleção.
      </p>
    </li>
  );
}
function Preview({ option }: { option: Row }) {
  return (
    <div style={{ overflowWrap: "anywhere" }}>
      <p>
        <b>
          {option.actor} · {option.id}
        </b>{" "}
        · {option.query}
      </p>
      <p>
        {option.actor === "ATLAS"
          ? "Buscar a página inicial ou o atacado do fabricante. A API e a permissão de leitura serão avaliadas separadamente."
          : option.actor === "MERCURY"
            ? "Buscar o item no catálogo, nos produtos ou nas coleções do fabricante. A variante ainda precisa de confirmação."
            : "Localizar a política de entrega e troca no site do fabricante. A página não confirma o frete da variante."}{" "}
        O índice pode retornar zero páginas aceitas. Nenhum resultado aprova
        fornecedor ou produto.
      </p>
    </div>
  );
}
export function Sourcing({ data: d, act, locked }: Row) {
  const [topic, select] = useState(""),
    [now, clock] = useState(Date.now);
  const busy = useRef(false);
  useEffect(() => {
    const next = Math.min(
      ...(d?.history ?? [])
        .map((x: Row) => x.until)
        .filter((x: number) => x > now),
    );
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => clock(Date.now()),
      Math.max(0, next - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [now, d]);
  if (!d) return null;
  const choice = d.options.find((v: Row) => v.id === topic);
  const disabled = locked || d.status !== "PRONTO";
  async function run() {
    if (!choice || busy.current || disabled) return;
    if (
      !confirm(
        "Autorizar uma única consulta Basic para " +
          choice.actor +
          "?\n" +
          choice.query +
          "\nConfirmo Researcher gratuito, PAYG OFF, sem cartão, com cota livre e uso da chave conferido de " +
          d.held +
          "/30 neste mês UTC. Reserva de 1 crédito. Sem repetição.",
      )
    )
      return;
    busy.current = true;
    try {
      await act("tavilyBatch", {
        id: crypto.randomUUID(),
        batch: choice.id,
        cycle: d.cycle,
        revision: d.revision,
        used: d.held,
        confirmation: "ONE_FREE_BASIC_V2",
      });
    } finally {
      busy.current = false;
      select("");
    }
  }
  return (
    <section aria-label="Lotes de pesquisa">
      <h3>Descoberta de fornecedores e produtos</h3>
      <p role="status">
        {d.status} · {d.cycle ?? "Mês N/D"} UTC · Uso com recibo{" "}
        {d.reported ?? "N/D"} · Comprometido {d.held ?? "N/D"}/{d.cap} créditos
        · Piloto incluído {d.pilot ?? "N/D"}
      </p>
      {d.status === "CONCILIAR" ? (
        <p role="alert">
          Verifique a reserva e o consumo com o titular. Não repetir. Nenhum
          desbloqueio automático.
        </p>
      ) : (
        <>
          <label>
            Tema da consulta
            <select
              style={{ width: "100%", minWidth: 0 }}
              value={choice ? topic : ""}
              disabled={disabled}
              onChange={(event) => select(event.target.value)}
            >
              <option value="">Escolher lote</option>
              {d.options.map((v: Row) => (
                <option key={v.id} value={v.id}>
                  {v.actor} · {v.id}
                </option>
              ))}
            </select>
          </label>
          {disabled && d.options.length > 0 && (
            <details>
              <summary>Ver consultas pendentes sem executar</summary>
              {d.options.map((v: Row) => (
                <Preview key={v.id} option={v} />
              ))}
            </details>
          )}
          {choice && !disabled && (
            <div aria-live="polite">
              <Preview option={choice} />
            </div>
          )}
          <button disabled={!choice || disabled} onClick={run}>
            Confirmar lote · 1 crédito
          </button>
          <p>
            Cada tema concluído fica encerrado. Sem IA paga. A triagem expira em
            24 h. A conferência da conta gratuita vale por 30 min.
          </p>
        </>
      )}
      {d.history.length === 0 && <p>Nenhum lote novo neste mês.</p>}
      {d.history.map((x: Row) => (
        <details key={x.batch + x.at} style={{ overflowWrap: "anywhere" }}>
          <summary>
            {x.batch} · {x.phase} · {x.reason}
          </summary>
          <p>
            {when(x.at)} BRT · Crédito reportado {x.credits ?? "N/D"} · Reserva{" "}
            {x.reserved} · Recibo {x.request_id ?? "N/D"}
          </p>
          {x.reason === "FILTERED" && x.rejected && (
            <p>
              Filtro total · nenhuma página passou pela triagem local. Os
              contadores abaixo mostram a primeira regra de descarte de cada
              resultado.
            </p>
          )}
          {x.reason === "EMPTY" && <p>O índice retornou uma lista vazia.</p>}
          {x.rejected && (
            <p>
              Descartes por endereço {x.rejected.URL}, privacidade{" "}
              {x.rejected.PRIVACY}, conteúdo {x.rejected.CONTENT} e duplicidade{" "}
              {x.rejected.DUPLICATE}.
            </p>
          )}
          {x.until && x.until <= Math.max(now, Date.now()) ? (
            <p>Observações vencidas. Histórico preservado.</p>
          ) : (
            <ul>
              {[...x.sources]
                .sort(
                  (a, b) =>
                    Object.keys(triage).indexOf(disposition(a)) -
                    Object.keys(triage).indexOf(disposition(b)),
                )
                .map((s: Row) => (
                  <Source key={s.evidence.rank} source={s} />
                ))}
            </ul>
          )}
        </details>
      ))}
    </section>
  );
}
