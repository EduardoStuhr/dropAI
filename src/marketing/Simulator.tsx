import React, { useState } from "react";
import {
  assumptions,
  budgets,
  forecast,
  scenarios,
  costs,
  normalize,
  samples,
  type Simulation,
} from "./finance";
import { labels, unit, readValue } from "../economics";
export const brl = (v: number | null) =>
  v == null
    ? "N/D"
    : (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ratio = (n: number | null, s = "×") =>
  n === null ? "N/D" : (n / 100).toFixed(2).replace(".", ",") + s;
const keys = ["cpm", "ctr", "cvr", ...costs] as const;
function raw(n: number) {
  const vals = assumptions(n);
  return Object.fromEntries(
    keys.map((k) => [
      k,
      ((vals[k] as number) / 100).toFixed(2).replace(".", ","),
    ]),
  );
}
export function Simulator({ initial }: { initial: number }) {
  const [budget, B] = useState(initial),
    [num, N] = useState(1),
    [sets, S] = useState(scenarios.map((_, i) => raw(i)));
  const models = sets.map(
    (set) =>
      Object.fromEntries(
        keys.map((k) => [
          k,
          readValue(
            k === "ctr" || k === "cvr" ? "returns" : k === "cpm" ? "price" : k,
            set[k],
          ),
        ]),
      ) as Simulation,
  );
  const results = models.map((m) => forecast(budget, m)),
    r = results[num];
  const input = (k: (typeof keys)[number]) => (
    <label key={k}>
      {k === "cpm"
        ? "CPM (R$)"
        : k === "ctr" || k === "cvr"
          ? k.toUpperCase() + " (%)"
          : labels[k] + " (" + unit(k) + ")"}
      <input
        maxLength={12}
        autoComplete="off"
        inputMode="decimal"
        value={sets[num][k]}
        aria-invalid={
          models[num][k] === null ||
          (k === "cpm" &&
            (models[num].cpm! < 100 || models[num].cpm! > 1000000))
        }
        onChange={(e) =>
          S(
            sets.map((set, i) =>
              i === num ? { ...set, [k]: e.target.value } : set,
            ),
          )
        }
      />
    </label>
  );
  const metrics = r
    ? [
        ["Mídia por dia¹", brl(r.day)],
        ["Mídia por mês", brl(r.budget)],
        ["Impressões", r.impressions],
        ["Cliques", r.clicks],
        ["Conversões", r.orders],
        ["CTR", ratio(r.ctr, "%")],
        ["CVR", ratio(r.cvr, "%")],
        ["CPM", brl(r.cpm)],
        ["CPC", brl(r.cpc)],
        ["CAC total", brl(r.cac)],
        ["ROAS líquido", ratio(r.roas)],
        ["Receita bruta", brl(r.gross)],
        ["Líquida de reembolsos", brl(r.net)],
        ["Contribuição pré-mídia", brl(r.contribution)],
        ["Após mídia", brl(r.after)],
        ["Operacional após fixos", brl(r.operating)],
        ["Tributo sobre lucro", brl(r.tax)],
        ["Resultado final", brl(r.result)],
        ["Saídas de caixa", brl(r.cash)],
        ["Equilíbrio em pedidos", r.breakEven ?? "N/D"],
        ["ROAS de equilíbrio", ratio(r.breakRoas)],
        ["Teto de mídia²", brl(r.maxSpend)],
      ]
    : [];
  return (
    <>
      <h2>Laboratório de mídia</h2>
      <p>
        APOLLO · Hipóteses sintéticas por 30 dias. Sem benchmarks, autorização
        ou previsão de retorno.
      </p>
      <div className="m-options">
        {budgets.map((v) => (
          <button key={v} aria-pressed={budget === v} onClick={() => B(v)}>
            {brl(v)}
          </button>
        ))}
      </div>
      <div className="m-grid">
        {scenarios.map((n, i) => (
          <button
            key={n}
            className="m-scenario"
            aria-pressed={num === i}
            onClick={() => N(i)}
          >
            <small>{n} · resultado sintético</small>
            <strong>{brl(results[i]?.result ?? null)}</strong>
            {results[i]?.orders ?? "N/D"} conversões
          </button>
        ))}
      </div>
      <div className="m-box">
        <h3>Parâmetros · {scenarios[num]}</h3>
        <div className="m-fields">
          {(
            ["cpm", "ctr", "cvr", "price", "acquisition", "freight"] as const
          ).map(input)}
        </div>
        <details>
          <summary>Demais parâmetros de custo da 006A</summary>
          <div className="m-fields">{costs.slice(3).map(input)}</div>
        </details>
        <p>
          CPM de R$ 1 a R$ 10.000. Taxas de 0 a 100%. Custos de R$ 0 a R$ 1
          milhão. Até duas casas decimais. Vazio significa desconhecido.
        </p>
        <button onClick={() => S(sets.map((v, i) => (i === num ? raw(i) : v)))}>
          Restaurar cenário
        </button>
      </div>
      {!r ? (
        <p role="alert">
          Cálculo bloqueado. Complete ou corrija os campos destacados.
        </p>
      ) : (
        <>
          <div className="m-stats">
            {metrics.map(([label, value]) => (
              <div key={label}>
                <small>{label}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
          <p>
            ¹ Média diária arredondada. Cálculo pelo total mensal. ² Limite
            matemático antes de prejuízo no volume simulado. Um novo cliente por
            conversão. N/D indica divisão indefinida ou equilíbrio inviável.
            Custos por pedido da 006A já incluem tributos de venda. A mídia sai
            uma única vez.
          </p>
        </>
      )}
      <h3>Contratos de métricas · amostra sintética</h3>
      <p>Agregados fictícios isolados da projeção. Nenhuma medição real.</p>
      <div className="m-stats">
        {normalize(samples).map((m) => (
          <div key={m.id}>
            <small>
              {m.source} · {m.day}
            </small>
            <b>
              {m.unit === "BRL_centavos"
                ? brl(m.value)
                : m.value + " " + m.unit}
            </b>
          </div>
        ))}
      </div>
    </>
  );
}
