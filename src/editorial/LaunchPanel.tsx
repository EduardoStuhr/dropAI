import { useState } from "react";
import type { Row } from "../core";
const stamp = (ts: number) =>
  new Date(ts).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";

export function LaunchPanel({ value: v, now }: Row) {
  const [choice, select] = useState("");
  if (
    !v ||
    v.releaseDate !== null ||
    v.social !== false ||
    v.tracking !== false ||
    v.render !== false ||
    v.verdict !== "NO-GO"
  )
    return null;
  const item = choice !== "" ? v.cards[Number(choice)] : null;
  return (
    <details className="launch46">
      <summary>Plano relativo ao lançamento · NO-GO</summary>
      <p>
        Referência interna · D0 sem autorização ou data. Social, geração e
        rastreamento desligados. Nenhuma tarefa programada.
      </p>
      <div className="launch-days">
        {v.calendar.map((x: Row) => (
          <article key={x.offset}>
            <b>
              D{x.offset > 0 ? "+" : ""}
              {x.offset} · {x.actor}
            </b>
            <p>{x.check}</p>
          </article>
        ))}
      </div>
      <h3>Preparação privada por ficha</h3>
      <small>
        {v.offline ? "Laboratório offline" : "Consulta interna"} ·{" "}
        {stamp(v.asOf)} · até 20 lotes recentes. Atualize a agenda para
        revalidar. Sem envio aos modelos.
      </small>
      {v.outline && now < v.outline.expires && (
        <p>
          Estrutura editorial revisada · {v.outline.format} v{v.outline.version}
          . A revisão do formato não licencia um produto.
        </p>
      )}
      {v.cards.some((x: Row) => x.until > now) ? (
        <label>
          Referência citada
          <select value={choice} onChange={(ev) => select(ev.target.value)}>
            <option value="">Selecionar uma ficha vigente</option>
            {v.cards.map(
              (x: Row, i: number) =>
                x.until > now && (
                  <option key={i} value={i}>
                    {x.name} · {x.supplier} · {x.sku ?? "SKU N/D"}
                  </option>
                ),
            )}
          </select>
        </label>
      ) : (
        <p>Nenhuma ficha de produto vigente neste recorte.</p>
      )}
      {item && item.until > now && (
        <article aria-live="polite">
          <b>
            {item.agent} · lote {item.ref} · {stamp(item.at)}
          </b>
          <p>
            Vigência até {stamp(item.until)}. Referência sem aprovação
            comercial.
          </p>
          <p>{item.gaps.join(" · ")}</p>
          <div className="launch-days">
            {item.preparation.map((x: Row) => (
              <article key={x.actor}>
                <b>{x.actor}</b>
                <p>{x.text}</p>
              </article>
            ))}
          </div>
        </article>
      )}
      <h3>Conceito, referência e mídia</h3>
      <div className="launch-days">
        {v.media.map((x: Row, i: number) => (
          <article key={x.kind}>
            <b>{x.kind}</b>
            <p>
              {i === 0 && v.outline && v.outline.expires <= now
                ? "Revalidar estrutura"
                : x.state}
            </p>
            <small>{x.rights}</small>
          </article>
        ))}
      </div>
      <h3>Contrato de conversão · nenhuma coleta</h3>
      {v.events.map((x: Row) => (
        <p key={x.type}>
          <b>{x.type}</b> · {x.proof} · N/D
        </p>
      ))}
    </details>
  );
}
