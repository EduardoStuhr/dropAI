import { useEffect, useState } from "react";
import type { Row } from "../core";
import { Database, RefreshCw, ShieldCheck } from "lucide-react";
import "./panel.css";
const labels: Record<string, string> = {
  operator: "Indicação de preço",
  fx: "Dólar de venda",
  candidate: "Candidato",
  variant: "Referência C4",
  stock: "Estoque por área",
  freight: "Estimativa de frete",
  cabos: "Estojo de cabos",
  mala: "Organizador de mala",
  rolo: "Rolo tira-pelos",
  BR: "Brasil",
};
const why: Record<string, string> = {
  checked: "Origem e escopo conferidos",
  withdraw: "Aprovação retirada",
  scope: "Escopo incompatível",
  conflict: "Conflito de evidência",
};
const date = (n: number) =>
  new Date(n).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
const usd = (v: number) => "US$ " + (v / 100).toFixed(2).replace(".", ",");
function value(r: Row) {
  const x = r.body;
  switch (r.kind) {
    case "operator":
      return (
        labels[r.topic] +
        " · R$ " +
        (x.price / 100).toFixed(2).replace(".", ",") +
        " · declarado"
      );
    case "fx":
      return (
        "R$ " + (x.rate / 10000).toFixed(4).replace(".", ",") + " por US$ 1"
      );
    case "stock":
      return x.warehouses
        .map((w: Row) => "Área " + w.area + " · " + w.units + " un.")
        .join(" / ");
    case "variant":
      return usd(x.price) + " por unidade · " + x.grams + " g";
    case "freight":
      return (
        usd(x.low) + " a " + usd(x.high) + " · " + x.options + " modalidades"
      );
    default:
      return labels[r.topic];
  }
}
export function SourcePanel({ page, api, read, paused }: Row) {
  const [price, editPrice] = useState(""),
    [observed, editDate] = useState("");
  const [state, set] = useState<Row>(),
    [busy, work] = useState(false),
    [note, notify] = useState(""),
    [error, warn] = useState(""),
    [topic, choose] = useState("cabos"),
    [now, clock] = useState(Date.now);
  async function load() {
    try {
      const s = await api("sources");
      clock(Date.now());
      set(s);
    } catch {
      set(undefined);
      warn(
        "Não foi possível consultar o registro. Confira sua sessão e o acesso do titular no QA.",
      );
    }
  }
  useEffect(() => {
    load();
    const t = setInterval(() => clock(Date.now()), 10000);
    return () => clearInterval(t);
  }, []);
  async function send(body: Row, question: string) {
    if (busy || !confirm(question)) return;
    work(true);
    warn("");
    notify("");
    try {
      const r = await api("sources", { id: crypto.randomUUID(), ...body });
      notify(
        r.replayed
          ? "Ação já registrada."
          : "Registro salvo. Nenhuma ação comercial foi autorizada.",
      );
    } catch (e) {
      warn(
        (e as Error).message +
          " Confira o histórico antes de qualquer nova ação.",
      );
    } finally {
      await load();
      work(false);
    }
  }
  const header = (
    <div className="line">
      <h2>
        <Database size={17} /> Registro de fontes
      </h2>
      <button
        disabled={busy}
        onClick={() => {
          warn("");
          load();
        }}
      >
        <RefreshCw size={15} /> Atualizar fontes
      </button>
    </div>
  );
  if (!state)
    return (
      <section>
        {header}
        <p role="status">{error || "Consultando referências salvas…"}</p>
      </section>
    );
  const { rows, logistics: l, c4 } = state;
  const inPage = (k: string) =>
    page === 3
      ? k === "candidate"
      : page === 2
        ? ["fx", "operator"].includes(k)
        : ["variant", "stock", "freight"].includes(k);
  const list = rows.filter((r: Row) => inPage(r.kind));
  const reviewed = (kind: string) =>
    rows.find(
      (r: Row) =>
        r.kind === kind &&
        r.status === "Revisada" &&
        !r.rejected &&
        r.expires > now &&
        r.topic === "cabos",
    );

  const selected = rows.find(
    (r: Row) =>
      r.topic === topic &&
      r.kind === "candidate" &&
      r.status === "Revisada" &&
      !r.rejected &&
      r.expires > now,
  );
  const [whole, part = ""] = price.split(/[.,]/);
  const cents = /^\d{1,6}(?:[.,]\d{1,2})?$/.test(price)
    ? Number(whole + part.padEnd(2, "0"))
    : 0;
  const candidate = reviewed("candidate"),
    variant = reviewed("variant"),
    stock = reviewed("stock"),
    freight = reviewed("freight");
  const collect = (
    kind: string,
    title: string,
    reason: string,
    scope: string,
    parent?: string,
  ) => (
    <div className="source-action">
      <button
        disabled={!!reason || read || busy || paused}
        onClick={() =>
          send(
            {
              op: "collect",
              kind,
              topic:
                kind === "candidate" ? topic : kind === "fx" ? "BR" : "cabos",
              parent: parent ?? null,
              confirm: true,
            },
            scope,
          )
        }
      >
        {title}
      </button>
      {reason && <small>{reason}</small>}
    </div>
  );
  const decision = (r: Row, d: string, reason: string, label: string) => (
    <button
      disabled={busy || read || (paused && d === "approve")}
      onClick={() =>
        send(
          { op: "review", fact: r.id, version: r.version, decision: d, reason },
          label +
            " • " +
            value(r) +
            "? " +
            why[reason] +
            ". Apenas para consulta, sem homologação ou venda.",
        )
      }
    >
      {label}
    </button>
  );
  const block = !variant
    ? "Vincule e revise a referência C4."
    : !c4.linked
      ? "Sem vínculo criptografado válido."
      : !l.active
        ? "Autenticação manual necessária."
        : l.used + 10 > l.totalLimit
          ? "Teto conjunto indisponível."
          : "";
  return (
    <div className="source-panel">
      <section>
        {header}
        <small>
          Somente referências válidas e revisadas entram na análise. A revisão é
          do titular. Demanda, venda e margem continuam N/D.
        </small>
        {paused && (
          <p className="ac-amber">
            Pausa ativa. Consultas externas e aprovações indisponíveis.
          </p>
        )}
        {error && (
          <p className="neg" role="alert">
            {error}
          </p>
        )}
        {note && <p role="status">{note}</p>}
        {page === 3 && (
          <>
            <h3>Identificar tema</h3>
            <p>
              Uma indicação manual organiza a investigação. Não confirma oferta,
              demanda ou preço. Para a trilha C4 selecione o tema de cabos.
            </p>
            <label>
              Tema de pesquisa{" "}
              <select value={topic} onChange={(e) => choose(e.target.value)}>
                {state.topics.map((k: string) => (
                  <option key={k} value={k}>
                    {labels[k]}
                  </option>
                ))}
              </select>
            </label>
            {collect(
              "candidate",
              "Registrar candidato",
              rows.some(
                (r: Row) =>
                  r.kind === "candidate" &&
                  r.topic === topic &&
                  r.expires > now,
              )
                ? "Tema já registrado nesta janela."
                : "",
              "Registrar apenas o tema " +
                labels[topic] +
                " indicado pelo titular?",
            )}
          </>
        )}
        {page === 2 && (
          <>
            <h3>Contexto cambial · Brasil</h3>
            <p>
              Banco Central do Brasil · SGS 1 · ODbL. Dólar de venda de
              referência. Sem pesquisa de demanda por produto ou conversão
              efetiva.
            </p>
            {collect(
              "fx",
              "Consultar BCB",
              !state.fx
                ? "Leitura BCB desligada."
                : list.some((r: Row) => r.kind === "fx" && r.expires > now)
                  ? "Referência na janela de cache."
                  : "",
              "Autorizar uma consulta ao BCB, série 1, últimos sete dias?",
            )}
            <h3>Referência informada pelo titular</h3>
            <small>
              Uso exclusivo para triagem. Mesmo revisada, a declaração fica fora
              dos agentes e cálculos. Informe somente preço observado nos
              últimos sete dias, sem projeções.
            </small>
            <div className="source-actions">
              <label>
                Tema{" "}
                <select
                  value={topic}
                  onChange={(e) => {
                    choose(e.target.value);
                    editPrice("");
                    editDate("");
                  }}
                >
                  {state.topics.map((k: string) => (
                    <option key={k} value={k}>
                      {labels[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Data da observação{" "}
                <input
                  type="date"
                  value={observed}
                  onChange={(e) => editDate(e.target.value)}
                />
              </label>
              <label>
                Preço unitário (R$){" "}
                <input
                  inputMode="decimal"
                  maxLength={9}
                  value={price}
                  onChange={(e) => editPrice(e.target.value)}
                />
              </label>
            </div>
            <div className="source-action">
              <button
                disabled={
                  read ||
                  busy ||
                  paused ||
                  !selected ||
                  !observed ||
                  !cents ||
                  cents > 10000000 ||
                  list.some(
                    (r: Row) =>
                      r.kind === "operator" &&
                      r.topic === topic &&
                      r.expires > now,
                  )
                }
                onClick={() =>
                  send(
                    {
                      op: "collect",
                      confirm: true,
                      kind: "operator",
                      topic,
                      parent: selected.id,
                      date: observed,
                      price: cents,
                    },
                    "Registrar o valor informado apenas como referência do titular?",
                  )
                }
              >
                Registrar indicação
              </button>
              {!selected && <small>Revise o tema no Radar de produtos.</small>}
            </div>
          </>
        )}
        {page === 5 && (
          <>
            <h3>Trilha C4 · cabos</h3>
            <p>
              Cache da variante · {c4.state}
              {c4.at ? " · " + date(c4.at) : ""}. Validade de 15 minutos.
              Expiração não indica falha de conexão.
            </p>
            {collect(
              "variant",
              "Vincular cache C4",
              !candidate
                ? "Revise o tema de cabos no radar primeiro."
                : c4.state !== "Fresca"
                  ? "Sem leitura fresca."
                  : list.some(
                        (r: Row) => r.kind === "variant" && r.expires > now,
                      )
                    ? "Referência já registrada."
                    : "",
              "Associar o registro local ao tema, sem consultar a CJ?",
              candidate?.id,
            )}
            <small>
              Leituras independentes · CN → BR · 1 peça · sem CEP. Uso CJ local
              hoje {l.used} pts · teto conjunto {l.totalLimit || "desligado"} ·
              teto logístico {l.logisticsLimit || "desligado"}.
            </small>
            <div className="source-actions">
              {collect(
                "stock",
                "Consultar estoque · 10 pts",
                !l.stock
                  ? "Estoque desligado."
                  : block ||
                      (list.some(
                        (r: Row) => r.kind === "stock" && r.expires > now,
                      )
                        ? "Estoque registrado."
                        : ""),
                "Confirmar uma leitura de estoque por variante na CJ por 10 pontos?",
                variant?.id,
              )}
              {collect(
                "freight",
                "Estimar frete · 10 pts",
                !l.freight
                  ? "Frete desligado."
                  : block ||
                      (!stock?.body.warehouses.some((w: Row) => w.units > 0)
                        ? "Falta saldo CN positivo revisado."
                        : list.some(
                              (r: Row) =>
                                r.kind === "freight" && r.expires > now,
                            )
                          ? "Estimativa registrada."
                          : ""),
                "Confirmar uma estimativa CJ por 10 pontos, uma peça CN → BR, sem CEP e sem escolher depósito?",
                variant?.id,
              )}
            </div>
            <h3>Subtotal indicativo</h3>
            {variant && freight && stock && state.calculation ? (
              <p>
                {state.calculation.usdCents.map(usd).join(" a ")} ·{" "}
                {state.calculation.brlCents &&
                rows.some(
                  (r: Row) =>
                    r.kind === "fx" &&
                    r.status === "Revisada" &&
                    !r.rejected &&
                    r.expires > now,
                )
                  ? state.calculation.brlCents
                      .map(
                        (n: number) =>
                          "R$ " + (n / 100).toFixed(2).replace(".", ","),
                      )
                      .join(" a ")
                  : "Conversão N/D"}
              </p>
            ) : (
              <p>N/D · preço e frete compatíveis ainda não revisados.</p>
            )}
            <small>
              Preço da plataforma e frete estimado. Sem garantia de estoque ou
              entrega. Receita efetiva, taxas, tributos e devoluções não
              integrados.
            </small>
          </>
        )}
      </section>
      {state.warnings
        .filter((w: Row) => inPage(w.kind))
        .map((w: Row, i: number) => (
          <p key={i}>
            Tentativa de {date(w.at)} · {labels[w.kind]} ·{" "}
            {w.state === "pending"
              ? "Pendente de conciliação"
              : "Falha ou bloqueio"}{" "}
            · {w.error || "Não repetir automaticamente."}
          </p>
        ))}
      {!list.length && (
        <section>
          <h3>Sem fonte registrada</h3>
          <p>Ainda não há evidência nesta área.</p>
        </section>
      )}
      {list.map((r: Row) => {
        const status = now >= r.expires ? "Expirada" : r.status;
        return (
          <section key={r.id}>
            <div className="line">
              <h3>
                {labels[r.kind]} · {labels[r.topic]}
              </h3>
              <small className="source-status">
                <ShieldCheck size={14} /> {status}
              </small>
            </div>
            <strong>{value(r)}</strong>
            <p>
              {r.origin} · {r.method} · {r.authority}
            </p>
            <small>{r.scope}</small>
            <p>
              {r.kind === "fx"
                ? "Boletim " + r.body.date
                : "Observado em " + date(r.observed)}{" "}
              · vence em {date(r.expires)}
            </p>
            <details>
              <summary>Rastreabilidade</summary>
              <p>
                Registro {r.id} · versão {r.version} · coleta{" "}
                {date(r.collected)}
              </p>
              {r.external && (
                <p>
                  {["operator", "fx"].includes(r.kind)
                    ? "Data de referência"
                    : "Leitura local CJ"}{" "}
                  · {r.external}
                </p>
              )}
              {r.parent && <p>Origem vinculada {r.parent}</p>}
              {r.reviewed && (
                <p>
                  Titular · {date(r.reviewed)} · {why[r.reason]}
                </p>
              )}
            </details>
            <div className="source-actions">
              {status === "Em revisão" &&
                decision(r, "approve", "checked", "Revisar e aceitar")}
              {status === "Revisada" &&
                decision(r, "revoke", "withdraw", "Revogar")}
              {["Em revisão", "Revisada"].includes(status) &&
                decision(r, "invalidate", "conflict", "Invalidar por conflito")}
            </div>
          </section>
        );
      })}
    </div>
  );
}
