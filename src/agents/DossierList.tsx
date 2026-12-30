import type { Row } from "../core";
import { fields, requirements } from "./monitor";
const date = (v: number) =>
  new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const brl = (c: number | null) =>
  c === null
    ? "N/D"
    : (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const priceLabels: Record<string, string> = {
  aquisicao: "Aquisição anunciada",
  varejo: "Varejo anunciado",
  frete: "Frete anunciado",
  sem_preco: "Preço",
};
function Triage({ monitor: m }: { monitor: Row }) {
  return (
    <section className="triage" aria-label="Monitoramento na consulta">
      <b>Monitoramento na consulta</b>
      <p>
        {m.products} fichas de produto · {m.flagged} fichas com alerta ·{" "}
        {m.expired} lotes vencidos · {m.invalid} inválidos · {m.duplicate}{" "}
        registros repetidos em quarentena.
      </p>
      <p>
        {m.nextExpiry
          ? "Primeira expiração em " + date(m.nextExpiry) + " BRT."
          : "Sem vencimento calculável."}{" "}
        Atualize o painel para revalidar. Sem consulta automática ou escrita na
        loja.
      </p>
      <details>
        <summary>1.4–1.10 · critérios e responsáveis</summary>
        {requirements.map(([id, title, owner, rule]) => (
          <div key={id} className="triage-rule">
            <strong>
              {id} · {title}
            </strong>
            <small>{owner}</small>
            <p>{rule}</p>
          </div>
        ))}
      </details>
    </section>
  );
}
function CardReview({ monitor: m }: { monitor: Row }) {
  const signal = m.priceSignal;
  return (
    <section className="triage" aria-label="Pendências da ficha">
      {m.flags.length > 0 && <p className="ac-amber">{m.flags.join(" · ")}</p>}
      {signal && (
        <p>
          {priceLabels[signal.kind]} · diferença entre citações de{" "}
          {brl(signal.differenceCents)} entre {date(signal.previousAt)} e{" "}
          {date(signal.currentAt)} BRT. Mesma URL normalizada e SKU citados.
          Condições da oferta N/D.
        </p>
      )}
      <b>{m.next}</b>
      {m.sheet && (
        <details>
          <summary>1.8 · ficha comercial · seleção bloqueada</summary>
          <dl>
            {Object.entries(fields).map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{m.sheet[key] === "citado" ? "Só citação" : "N/D"}</dd>
              </div>
            ))}
          </dl>
          <p>
            1.9 · Vínculo Shopify N/D. Sem confirmação de variante ou
            autorização de venda.
          </p>
        </details>
      )}
      <small>
        1.10 · Comunicação com fornecedor N/D. Automação desativada.
      </small>
    </section>
  );
}
export function DossierList({ view }: { view: Row }) {
  return (
    <details
      className="research-files"
      style={{ overflowWrap: "anywhere", minWidth: 0 }}
    >
      <summary>
        Fichas de triagem · {view.total} ·{" "}
        {view.offline ? "Laboratório offline" : "QA privado"}
      </summary>
      <p>
        Consulta em {date(view.asOf)} BRT. Últimas 24 h, até 200 lotes.{" "}
        {view.held} lotes vencidos ou sem vínculo válido. Exibição de até 60
        fichas, com as quatro versões mais recentes de cada.
      </p>
      {view.monitor && <Triage monitor={view.monitor} />}
      {!view.cards.length && (
        <p>
          Sem fichas recentes com citação e registro de execução. Dados
          comerciais N/D.
        </p>
      )}
      {view.cards.map((x: Row, i: number) => (
        <details key={JSON.stringify([x.supplier, x.name, x.sku, x.kind])}>
          <summary>
            {i + 1}. {x.name} ·{" "}
            {x.kind === "supplier" ? "Fornecedor citado" : x.supplier} ·{" "}
            {x.revisions} registro(s){" "}
            {x.conflicts.length > 0 ? "· Divergência" : ""}
          </summary>
          <p>
            Sem prova comercial · SKU {x.sku ?? "N/D"} · estoque, custo entregue
            e contribuição N/D
          </p>
          {x.conflicts.length > 0 && (
            <p className="ac-amber">
              Conferir divergência de {x.conflicts.join(", ")} antes de
              comparar.
            </p>
          )}
          {x.monitor && <CardReview monitor={x.monitor} />}
          <ol>
            {x.observations.map((o: Row, j: number) => (
              <li key={j}>
                <b>
                  {o.actor} · {o.run} · {date(o.at)} BRT
                </b>
                <p>
                  {o.name} · {priceLabels[o.priceKind]} {brl(o.cents)} ·{" "}
                  {o.hosts.join(", ")}
                </p>
                <small>
                  Declarações da página · origem {o.origin} · disponibilidade{" "}
                  {o.availability}. Revisar até {date(o.until)} BRT.
                </small>
              </li>
            ))}
          </ol>
        </details>
      ))}
      <p>
        ATLAS confere demanda. MERCURY confere identidade e variante. TITAN
        verifica fornecedor, prazo e estoque. APOLLO revisa lacunas no lote de
        origem. IRIS e SENTINEL conferem políticas e divergências. NEXUS mantém
        a decisão pendente.
      </p>
      <small>
        Responsabilidades sugeridas. Nenhuma tarefa adicional iniciada. Consulte
        o lote pelo fluxo para conferir cada citação.
      </small>
    </details>
  );
}
