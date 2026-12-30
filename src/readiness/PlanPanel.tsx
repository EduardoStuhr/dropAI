import { useEffect, useState } from "react";
import type { Row } from "../core";
import { plan, edition } from "./plan";
import { amounts, reconcile } from "./settlement";

const when = (t: number) =>
  new Date(t).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
const usd = (n: number) => "US$ " + (n / 1e6).toFixed(6).replace(".", ",");
const brl = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function Draft() {
  const [v, set] = useState<Record<string, string>>({}),
    [gateway, select] = useState("");
  const value = gateway ? reconcile(v) : null;
  return (
    <details className="draft-cash">
      <summary>APOLLO · conferir repasse manual em BRL</summary>
      <p>
        Rascunho local sem gravação. Use um só extrato e período, sem
        identificadores. Não repita descontos entre campos. Informe zero somente
        se confirmado. Exclua pedidos de teste. Pagamento processado não
        comprova liquidação. Confira tarifas no extrato e mantenha a mensalidade
        e taxas cobradas em fatura separada fora deste repasse.
      </p>
      <label>
        Gateway
        <select
          value={gateway}
          onChange={(e) => {
            set({});
            select(e.target.value);
          }}
        >
          <option value="">Selecione</option>
          <option>Mercado Pago</option>
          <option>Stripe</option>
        </select>
      </label>
      <div className="auditProof">
        {Object.entries(amounts).map(([k, label]) => (
          <label key={k}>
            {label}
            <input
              inputMode="decimal"
              disabled={!gateway}
              autoComplete="off"
              placeholder="N/D"
              maxLength={11}
              value={v[k] ?? ""}
              onChange={(e) => set({ ...v, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <p role="status">
        {!value
          ? "Repasse esperado e diferença N/D. Preencha os valores em reais com até duas casas."
          : "Esperado " +
            brl(value.expected) +
            " · recebido menos esperado " +
            brl(value.difference) +
            (value.difference !== 0
              ? " · divergência a investigar."
              : " · igualdade aritmética apenas.")}
      </p>
      <p>
        Não valida a conta, taxas, faturamento, lucro ou recebimento efetivo.
        Débito líquido exige análise separada.
      </p>
      <button
        onClick={() => {
          set({});
          select("");
        }}
      >
        Limpar rascunho
      </button>
    </details>
  );
}
export function PlanView({ data, save, busy, read }: Row) {
  const [section, choose] = useState(0);
  const s = data.signals,
    u = s.usage,
    l = s.logistics,
    a = plan[section];
  return (
    <div className="roadmap">
      <small>
        Leitura D1 · {when(s.asOf)} · edição {edition}
      </small>
      <h2>Plano operacional · nove etapas</h2>
      <p>
        Revisar registra somente leitura do critério pelo titular. Todos os
        itens continuam sem aprovação de lançamento. As quatro decisões
        conjuntas ficam fora do painel.
      </p>
      <div className="auditProof">
        <div>
          <b>Consumo de IA · {s.day} BRT</b>
          <p>
            {u.calls} de {u.callCap} chamadas na política padrão. Estimativa{" "}
            {usd(u.settled)} · reservas em aberto {usd(u.held)}.
          </p>
          <small>
            Diferença contábil do limite padrão {usd(u.remaining)} · reserva web{" "}
            {usd(u.reserve)} · mês {usd(u.monthUsage)} de {usd(u.monthly)}.
            Fatura e crédito do provedor N/D. Sem reconciliação de cache ou tier
            no histórico. A reserva não garante o custo máximo.
          </small>
        </div>
        <div>
          <b>Recebimento e logística</b>
          <p>
            Tarifas, liquidação e pedidos N/D. Retrato de catálogo recente{" "}
            {l.snapshotAt ? when(l.snapshotAt) : "N/D"} · mudanças pendentes{" "}
            {l.changes ?? "N/D"}.
          </p>
          <small>
            {l.reviewed} de {l.steps} procedimentos revisados. Sem autorização
            de envio. {s.research.count} fichas de triagem vigentes.
          </small>
        </div>
      </div>
      <h3>Alertas da consulta</h3>
      {s.alerts.length ? (
        <ul>
          {s.alerts.map((x: string) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : (
        <p>Nenhum alerta técnico adicional nesta leitura. NO-GO mantido.</p>
      )}
      <div className="auditChoices" role="group" aria-label="Etapas do plano">
        {plan.map((p, i) => (
          <button
            key={i}
            aria-pressed={section === i}
            onClick={() => choose(i)}
          >
            {i + 1}. {p.title}
          </button>
        ))}
      </div>
      <h3>{a.title}</h3>
      <p>Recursos existentes · {a.available}</p>
      <p>Bloqueio · {a.block}</p>
      {section === 1 && <Draft />}
      {a.items.map((x) => {
        const state = data.state[x.id];
        const joint = x.owner === "Eduardo e Dot";
        return (
          <details key={x.id}>
            <summary>
              <b>
                {x.id} · {x.title}
              </b>
              <span>
                {joint
                  ? "Em conjunto"
                  : state?.reviewed
                    ? "Critério lido"
                    : "Pendente"}
              </span>
            </summary>
            <p>Responsável · {x.owner}</p>
            <p>Prova necessária · {x.proof}</p>
            <small>
              {state
                ? "Registro do titular v" +
                  state.version +
                  " · " +
                  when(state.at)
                : "Sem revisão registrada"}{" "}
              · aceite N/D
            </small>
            {joint ? (
              <p>Decisão reservada a Eduardo e Dot.</p>
            ) : (
              <button
                disabled={
                  busy ||
                  read ||
                  (!state?.reviewed && (s.paused || s.scheduled))
                }
                onClick={() => save(x.id, state)}
              >
                {state?.reviewed
                  ? "Reabrir revisão"
                  : "Registrar leitura do critério"}
              </button>
            )}
          </details>
        );
      })}
      {(s.paused || s.scheduled) && (
        <p>
          Registro de leitura bloqueado pela pausa ou agenda. A consulta
          continua disponível.
        </p>
      )}
    </div>
  );
}

// Export the dated, owner-only projection, never a database dump or draft amounts.
function download(data: Row) {
  const s = data.signals;
  const lines = [
    "dropAI · NO-GO · leitura de QA em " + when(s.asOf),
    "Plano v" +
      edition +
      " · nenhuma aprovação, automação ou autorização de gasto.",
    "Consumo de IA estimado " +
      usd(s.usage.settled) +
      " · reserva em aberto " +
      usd(s.usage.held) +
      " · " +
      s.day +
      " BRT",
    "Fichas vigentes " +
      s.research.count +
      " · produtos em triagem " +
      s.research.products +
      " · pedidos e margem N/D.",
    "Alertas da consulta",
    ...s.alerts,
    ...plan.flatMap((a, i) => [
      "",
      i + 1 + ". " + a.title,
      a.available,
      a.block,
      ...a.items.flatMap((x) => [
        x.id + " · " + x.title + " · " + x.owner,
        "Evidência necessária · " + x.proof,
        (data.state[x.id]?.reviewed
          ? "Leitura registrada em " + when(data.state[x.id].at)
          : "Pendente") + " · aceite N/D",
      ]),
    ]),
  ];
  const url = URL.createObjectURL(
    new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.download = "dropAI-plano-" + s.day + ".txt";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Board({ api, read }: Row) {
  const [data, set] = useState<Row>(),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  async function refresh(body?: Row, exporting = false) {
    wait(true);
    warn("");
    try {
      if (body) await api("plan", body);
      const r = await api("plan");
      if (
        !r?.signals ||
        r.edition !== edition ||
        r.release !== false ||
        r.verdict !== "NO-GO"
      )
        throw Error();
      set(r);
      if (exporting) download(r);
    } catch {
      set(undefined);
      warn(
        "Plano indisponível. Atualize e confira sessão, versão e pausa antes de tentar outra revisão.",
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <section aria-busy={busy}>
      <button disabled={busy} onClick={() => refresh()}>
        Atualizar plano
      </button>
      <button disabled={busy || !data} onClick={() => refresh(undefined, true)}>
        Baixar lista atualizada · TXT
      </button>
      {error && <p role="alert">{error}</p>}
      {data && (
        <PlanView
          data={data}
          read={read}
          busy={busy}
          save={(item: string, s?: Row) =>
            refresh({
              id: crypto.randomUUID(),
              item,
              edition,
              version: s?.version ?? 0,
              action: s?.reviewed ? "reopen" : "review",
            })
          }
        />
      )}
    </section>
  );
}
