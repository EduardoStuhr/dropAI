import { demos } from "./marketing/scenarios.ts";
import React, { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ShieldCheck,
  FlaskConical,
  ScanSearch,
} from "lucide-react";
import { historical, briefs, dossier, combo, type Dossier } from "./assessment";
import { checks, roadblocks, consulted, revision, products } from "./research";
import {
  calculate,
  volumes,
  labels,
  keys,
  readValue,
  sensitivity,
  unit,
  type Inputs,
} from "./economics";
import type { Row } from "./core";
import "./commercial.css";
const fmt = (value: number | null, currency = "BRL") =>
  value === null
    ? "—"
    : (value / 100).toLocaleString("pt-BR", { style: "currency", currency });
function Table({
  headers,
  rows,
  name,
}: {
  name: string;
  headers: string[];
  rows: React.ReactNode[][];
}) {
  return (
    <div tabIndex={0} role="region" aria-label={name} className="ctable">
      <table aria-label={name}>
        <thead>
          <tr>
            {headers.map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Links({ rows }: { rows: string[][] }) {
  return (
    <>
      {rows.map(([name, url, note]) => (
        <div className="entry" key={name}>
          <a href={url} target="_blank" rel="noreferrer">
            {name} ↗
          </a>
          <p>{note}</p>
        </div>
      ))}
      <small>
        Consulta documental em {consulted} • aplicabilidade pendente
      </small>
    </>
  );
}
const decimal = (n: number | null) =>
  n === null ? "—" : (n / 100).toFixed(2).replace(".", ",");
function Simulator() {
  const [scenario, set] = useState("Base"),
    [orders, Q] = useState(100);
  const [models, edit] = useState<Record<string, Record<string, string>>>({});
  const fields = models[scenario] || {};
  const values = Object.fromEntries(
    keys.map((k) => [k, readValue(k, fields[k] || "")]),
  ) as Inputs;
  const { result: r, missing } = calculate(values, orders);
  const deltas = sensitivity(values, orders);
  const apply = (record: Record<string, string>) =>
    edit({ ...models, [scenario]: record });
  const fill = () =>
    apply(
      Object.fromEntries(
        keys.map((k) => [
          k,
          k === "days"
            ? String(demos[scenario][k])
            : decimal(demos[scenario][k]),
        ]),
      ),
    );
  return (
    <section>
      <div className="line">
        <h2>
          <FlaskConical size={17} /> Cenário sintético
        </h2>
        <div className="row">
          {Object.keys(demos).map((k) => (
            <button
              key={k}
              aria-pressed={scenario === k}
              onClick={() => set(k)}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
      <p>
        Simulação independente dos produtos. Um novo cliente por pedido, sem
        recuperação do item devolvido. Valores em reais por pedido, exceto fixos
        mensais, aporte, dias e percentuais. Alterações ficam nesta aba e não
        entram em decisões.
      </p>
      <div className="row">
        <button onClick={fill}>Carregar exemplo sintético</button>
        <button onClick={() => apply({})}>Limpar cenário</button>
        <label>
          Pedidos por mês
          <select value={orders} onChange={(e) => Q(Number(e.target.value))}>
            {volumes.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="cfields">
        {keys.map((k) => (
          <label key={k}>
            {labels[k]} ({unit(k)})
            <input
              inputMode="decimal"
              value={fields[k] ?? ""}
              placeholder="Desconhecido"
              aria-invalid={!!fields[k] && values[k] === null}
              onChange={(e) => apply({ ...fields, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <p>
        Devoluções reduzem a receita uma vez. A perda adicional exclui o
        reembolso, o frete e o custo já registrados. Use no máximo duas casas
        decimais, dias inteiros e zero somente se declarado.
      </p>
      {!r ? (
        <p role="status">
          Cálculo bloqueado • {missing.length} campos ausentes ou inválidos.
        </p>
      ) : (
        <>
          <h3>{orders} pedidos • valores exclusivamente simulados</h3>
          <div className="cgrid">
            {Object.entries({
              "Receita efetiva / pedido": r.revenue,
              "Custo entregue / pedido": r.delivered,
              "Contribuição após CAC / pedido": r.contribution,
              "Resultado operacional / mês": r.operating,
              "Líquido estimado / mês": r.net,
              "Giro estimado": r.working,
            }).map(([k, v]) => (
              <div className="cb" key={k}>
                <small>{k}</small>
                <strong>{fmt(v)}</strong>
              </div>
            ))}
          </div>
          <p>
            CAC {fmt(r.cac)} • CAC máximo após fixos {fmt(r.maxCac)} • ROAS{" "}
            {decimal(r.roas100)} • equilíbrio {r.breakEven ?? "—"} pedidos •
            retorno do aporte e giro {decimal(r.payback100)} meses.
          </p>
          <details>
            <summary>Memória de cálculo</summary>
            <p>
              Por pedido • reembolso {fmt(r.refunds)}, logística reversa{" "}
              {fmt(r.reverse)}, reserva adicional {fmt(r.reserve)}, tributo de
              venda {fmt(r.tax)}, pagamento {fmt(r.payment)}, plataforma{" "}
              {fmt(r.platform)}. Margem antes do CAC {fmt(r.margin)}.
            </p>
            <p>
              Mensal • bruto {fmt(r.gross)}, receita efetiva {fmt(r.effective)},
              contribuição {fmt(r.monthlyContribution)}, fixos{" "}
              {fmt(values.fixed)}, tributo sobre lucro {fmt(r.profitTax)}. Giro
              proporcional a dias de saída de caixa em mês de 30 dias. Traços
              indicam cálculo indefinido ou inviável.
            </p>
          </details>
          <Table
            name="Volumes simulados"
            headers={[
              "Pedidos",
              "Receita efetiva",
              "Contribuição",
              "Operacional",
              "Líquido",
              "Giro",
            ]}
            rows={volumes.map((v) => {
              const f = calculate(values, v).result!;
              return [
                v,
                ...[
                  f.effective,
                  f.monthlyContribution,
                  f.operating,
                  f.net,
                  f.working,
                ].map((x) => fmt(x)),
              ];
            })}
          />
          <h3>Sensibilidade do líquido mensal</h3>
          <p>
            Um parâmetro de cada vez. Variação de R$ 1, um ponto percentual, um
            dia ou um pedido. Sem elasticidade inferida. Valores fora dos
            limites aparecem com traço.
          </p>
          <Table
            name="Sensibilidade"
            headers={[
              "Parâmetro",
              "Redução • diferença",
              "Aumento • diferença",
            ]}
            rows={[...keys, "volume" as const].map((k) => [
              k === "volume" ? "Pedidos" : labels[k],
              ...deltas.filter((s) => s.key === k).map((s) => fmt(s.delta)),
            ])}
          />
        </>
      )}
    </section>
  );
}
const views = [
  "Radar",
  "Evidências",
  "Fornecimento",
  "Simulador",
  "Riscos",
  "Revisão",
  "Relatório",
];
function Supply({ d }: { d: Dossier }) {
  const bundle = combo({}, d.day);
  return (
    <>
      <section>
        <h2>Origens de fornecimento</h2>
        <details>
          <summary>
            Custos e premissas • {d.finance.missing.length} pendências
          </summary>
          <Table
            name="Premissas"
            headers={["Campo", "Estado", "Referência"]}
            rows={d.costs.map((c) => [
              labels[c.key],
              c.status,
              c.source || "—",
            ])}
          />
        </details>
        <p>
          Nenhum fornecedor homologado. Valores de vitrine não são cotações.
          Custo, MOQ, local de estoque, saldo, frete, prazo, rastreio,
          devolução, personalização, integração e API permanecem desconhecidos.
        </p>
        {d.supply.map((s) => (
          <div key={s.name} className="entry">
            <div className="line">
              <b>
                {s.name} • {s.role}
              </b>
              {s.url && (
                <a href={s.url} target="_blank" rel="noreferrer">
                  Fonte • {s.consulted} ↗
                </a>
              )}
            </div>
            <p>
              {s.listing &&
                s.listing.currency &&
                s.variant +
                  " • " +
                  fmt(s.listing.value, s.listing.currency) +
                  " • "}
              {s.note}
            </p>
            <small>{s.confidence} • custo entregue indisponível</small>
          </div>
        ))}
      </section>
      <section>
        <h2>Combo viagem • kit e estojo</h2>
        <Table
          name="Envio do combo"
          headers={[
            "Envio",
            "Kit",
            "Estojo",
            "Frete kit",
            "Frete estojo",
            "Frete único",
            "Subtotal",
          ]}
          rows={["Separado", "Conjunto"].map((t, i) => [
            t,
            ...bundle.goods.map((x) => fmt(x)),
            i ? "N/A" : fmt(bundle.freight[0]),
            i ? "N/A" : fmt(bundle.freight[1]),
            i ? fmt(bundle.joint) : "N/A",
            fmt(i ? bundle.together : bundle.separate),
          ])}
        />
        <p>
          Economia desconhecida. Faltam cotações equivalentes para a mesma rota,
          data, embalagem e quantidade. Traço indica valor desconhecido.
        </p>
      </section>
    </>
  );
}
type Props = {
  api: (path: string, b?: Row) => Promise<Row>;
  admin: boolean;
  paused: boolean;
  fail: (e: Error) => void;
};
export function Commercial({ api, admin, paused, fail }: Props) {
  const [id, pick] = useState(products[0].id),
    [tab, T] = useState(0),
    [meta, M] = useState<Row>(),
    [busy, B] = useState(false),
    [msg, N] = useState(""),
    [reason, R] = useState(""),
    [decision, D] = useState("Pedir evidências");
  const [ref, change] = useState<Record<string, string>>({});
  const refresh = async () => M(await api("review"));
  useEffect(() => {
    refresh().catch(fail);
  }, []);
  if (meta && meta.revision !== revision)
    return <p role="alert">Versão divergente. Recarregue o painel.</p>;
  if (!meta) return <section role="status">Consultando as revisões…</section>;
  const list = products.map((p) => dossier(p.id, meta.day)),
    d = list.find((p) => p.product.id === id)!;
  const history = meta.history.filter((h: Row) => h.product === id);
  const last = history.find((h: Row) => h.revision === revision);
  const closed = last && last.decision !== "Pedir evidências";
  const send = async (op: string) => {
    B(true);
    try {
      await api("review", {
        op,
        product: id,
        revision,
        request: crypto.randomUUID(),
        expected: meta.seq[id] ?? 0,
        decision,
        reason,
      });
      N(
        op === "analyze"
          ? "Seis tarefas locais registradas na Central de agentes."
          : "Decisão registrada sem ação comercial.",
      );
      R("");
      D("Pedir evidências");
    } catch (e) {
      fail(e as Error);
    } finally {
      B(false);
      await refresh().catch(fail);
    }
  };
  const current = (v: Dossier) =>
    meta.history.find(
      (h: Row) => h.product === v.product.id && h.revision === revision,
    )?.decision === "Rejeitar"
      ? "Rejeitado"
      : v.status;
  const target = readValue("price", ref[id] || "");
  return (
    <div className="commercial">
      <div className="line">
        <div>
          <small>
            BRASIL • {revision} • {consulted}
          </small>
          <h2>Validação comercial</h2>
        </div>
        <div className="row">
          <ShieldCheck size={16} />
          Somente pesquisa
        </div>
      </div>
      <div className="cgrid">
        {list.map((v) => (
          <button
            key={v.product.id}
            className="choice"
            aria-pressed={id === v.product.id}
            onClick={() => {
              pick(v.product.id);
              N("");
              R("");
              D("Pedir evidências");
            }}
          >
            <small>{v.product.variant}</small>
            <strong>{v.product.name}</strong>
            <span>
              {v.range?.map((x) => fmt(x)).join(" a ") || "Sem preço recente"}
            </span>
            <small>{current(v)}</small>
          </button>
        ))}
      </div>
      <small>
        Faixa de anúncios de varejo observados • variantes diferentes, sem
        frete. Registros marcados como desatualizados ficam fora da faixa.
      </small>
      <div role="group" aria-label="Seções da validação" className="row">
        {views.map((v, i) => (
          <button key={v} aria-pressed={i === tab} onClick={() => T(i)}>
            {v}
          </button>
        ))}
      </div>
      {msg && <div role="status">{msg}</div>}
      {tab === 0 && (
        <section>
          <div className="line">
            <h2>{d.product.name}</h2>
            <span>{d.score ?? "Sem nota comercial"}</span>
          </div>
          <p>
            {d.product.risk} Sem demanda quantificada, custo entregue ou margem
            confirmada. As faixas são referências de concorrência, sem
            inferência de vendas.
          </p>
          <div className="row">
            {d.scores.map((s) => (
              <span className="criterion" key={s.axis}>
                {s.axis} {s.points ?? "—"}/{s.max}
              </span>
            ))}
          </div>
          <p>
            Somente evidência confirmada pontua. Mínimo de 75/100, todas as
            dimensões positivas, amostra, validação, custos essenciais completos
            e resultado positivo. Pendências sempre prevalecem.
          </p>
          <h3>Estudo histórico • preenchimento opcional</h3>
          <p>
            Sem arquivo privado. Registro temporário por candidato, sem envio ou
            pontuação automática.
          </p>
          <details>
            <summary>Inserir referências em lote</summary>
            <label>
              Uma linha no formato produto|nota|preço, separada por ponto e
              vírgula
              <input
                autoComplete="off"
                maxLength={1024}
                placeholder="Cole a linha do relatório privado"
                onChange={(e) => {
                  const values = historical(e.target.value);
                  if (values) {
                    change(values);
                    e.target.value = "";
                    N("Referências históricas carregadas apenas nesta tela.");
                  } else
                    N(
                      "Use os códigos " +
                        products.map((p) => p.id).join(", ") +
                        " e preços com duas casas.",
                    );
                }}
              />
            </label>
            <button
              onClick={() => {
                change({});
                N("Referências temporárias removidas.");
              }}
            >
              Remover referências
            </button>
          </details>
          <div className="row">
            <label>
              Preço-alvo histórico (R$)
              <input
                inputMode="decimal"
                placeholder="Não informado"
                value={ref[id] || ""}
                onChange={(e) => change({ ...ref, [id]: e.target.value })}
              />
            </label>
            <label>
              Nota histórica / 100
              <input
                type="number"
                min="0"
                max="100"
                placeholder="Não informada"
                value={ref[id + "score"] || ""}
                onChange={(e) => {
                  if (e.currentTarget.validity.valid)
                    change({ ...ref, [id + "score"]: e.target.value });
                }}
              />
            </label>
          </div>
          <Table
            name="Comparação histórica"
            headers={["Referência", "Varejo observado", "Alvo menos oferta"]}
            rows={d.market.map((f) => [
              f.id + " • " + f.variant,
              fmt(f.value) + (f.upper ? " a " + fmt(f.upper) : ""),
              target === null || f.upper !== null
                ? "—"
                : fmt(target - f.value!),
            ])}
          />
          <p>
            A diferença não é margem. Frete, qualidade e condições podem variar.
          </p>
        </section>
      )}
      {tab === 1 && (
        <>
          <section>
            <h2>Evidências • {d.product.name}</h2>
            <p>
              Consulta em {consulted}. Data de publicação e índice de
              reclamações indisponíveis. As avaliações agregadas pertencem ao
              anúncio.
            </p>
            {d.audit.records.map((f) => (
              <div className="entry" key={f.id}>
                <div className="line">
                  <a href={f.url!} target="_blank" rel="noreferrer">
                    {f.source} • {f.id} v{f.version} <ArrowUpRight size={14} />
                  </a>
                  <b>
                    {fmt(f.value, f.currency!)}
                    {f.upper ? " a " + fmt(f.upper) : ""}
                  </b>
                </div>
                <p>
                  {f.variant} • {f.condition} • {f.note}
                </p>
                <small>
                  {f.kind} • {f.stale ? "desatualizado" : f.category} •{" "}
                  {f.state} • confiança {f.confidence} • {f.author}
                </small>
                <small>
                  {f.rating
                    ? f.rating + "/5 em " + f.reviews + " avaliações"
                    : "Avaliações indisponíveis"}
                </small>
              </div>
            ))}
          </section>
          <section>
            <h2>Limites da pesquisa</h2>
            <Links rows={roadblocks} />
          </section>
        </>
      )}
      {tab === 2 && <Supply d={d} />}
      <div hidden={tab !== 3}>
        <Simulator />
      </div>
      {tab === 4 && (
        <section>
          <h2>Triagem brasileira</h2>
          <p>
            {d.product.risk} Revisão jurídica, fiscal e aduaneira necessária.
            Sem parecer definitivo.
          </p>
          <Links rows={checks} />
        </section>
      )}
      {tab === 5 && (
        <section>
          <h2>Revisão humana • {d.product.name}</h2>
          <p>
            {revision} • {current(d)} • custo entregue desconhecido •{" "}
            {d.product.risk}
          </p>
          <p>{d.blockers.join(" · ")}</p>
          <p>
            Fontes da versão • {d.audit.records.map((f) => f.id).join(", ")}.
            Sem ação em loja, pagamento ou publicação.
          </p>
          <p>
            {meta.authorized
              ? "Titular 01 • sessão e identidade verificadas"
              : "Decisão restrita ao titular identificado por sessão administrativa e identidade verificada."}
          </p>
          <div className="row">
            <label>
              Decisão
              <select value={decision} onChange={(e) => D(e.target.value)}>
                <option>Pedir evidências</option>
                <option>Rejeitar</option>
                <option disabled={!d.eligible}>Aprovar</option>
              </select>
            </label>
            <label>
              Motivo
              <select value={reason} onChange={(e) => R(e.target.value)}>
                <option value="">Selecione</option>
                {meta.reasons.map((v: string) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <button
              disabled={!reason || closed || !meta.authorized || paused || busy}
              onClick={() => send("decide")}
            >
              Registrar decisão
            </button>
            <button onClick={() => refresh().catch(fail)}>
              Atualizar histórico
            </button>
          </div>
          {history.map((h: Row) => (
            <details key={h.revision + h.sequence}>
              <summary>
                {h.revision} • {h.sequence} • {h.decision} •{" "}
                {new Date(h.at).toLocaleString("pt-BR")}
              </summary>
              <p>
                {h.reviewer} • {h.reason}
              </p>
              <p>{JSON.parse(h.snapshot).blockers.join(" · ")}</p>
            </details>
          ))}
        </section>
      )}
      {tab === 6 && (
        <section>
          <div className="line">
            <h2>Relatório executivo • {d.product.name}</h2>
            <button
              disabled={!admin || busy || paused}
              onClick={() => send("analyze")}
            >
              <ScanSearch size={15} />
              Registrar seis análises locais
            </button>
          </div>
          <p>
            {current(d)} • custo entregue, contribuição e resultado
            indisponíveis.
          </p>
          {briefs(d).map((a) => (
            <div className="entry" key={a.actor}>
              <b>{a.actor}</b>
              <p>{a.answer}</p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
