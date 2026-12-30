import { Board } from "./PlanPanel";
import { useEffect, useState } from "react";
import {
  Download,
  RefreshCw,
  ShieldAlert,
  LockKeyhole,
  ChevronDown,
  ArrowRight,
} from "lucide-react";
import type { Row } from "../core";
import "./report.css";
const time = (t: string | number) =>
  new Date(t).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
export function Readiness({ api, read, paused }: Row) {
  const [data, update] = useState<Row>(),
    [busy, wait] = useState(true),
    [error, warn] = useState(""),
    [page, select] = useState("Áreas"),
    [result, tell] = useState("");
  async function refresh(download = false) {
    wait(true);
    warn("");
    try {
      const d = await api("readiness");
      if (
        d?.verdict !== "NO-GO" ||
        d.release !== false ||
        d.commercial !== false ||
        d.version !== "10B.1" ||
        !d.probe ||
        !d.history ||
        !Array.isArray(d.areas) ||
        !Array.isArray(d.profiles)
      )
        throw Error();
      update(d);
      if (download) {
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "dropAI-prontidao-10B.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      update(undefined);
      warn(
        "Relatório indisponível. Confira a sessão do titular e o ambiente de QA.",
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const p = data?.probe;
  async function probe() {
    if (
      !p?.available ||
      busy ||
      read ||
      paused ||
      !confirm(
        "Confirma uma consulta Product Details para CJGJ1734054-Gray? Reserva única de 10 pontos CJ. Sem nova tentativa ou consulta C4.",
      )
    )
      return;
    wait(true);
    try {
      const r = await api("cj-details", {
        id: crypto.randomUUID(),
        day: p.day,
        confirmation: "C4_PRODUCT_QUERY_ONCE_10",
      });
      tell(r.diagnostic);
    } catch {
      tell("Resultado incerto ou bloqueado. Verifique a reserva. Não repetir.");
    }
    await refresh();
  }
  return (
    <div className="audit10" aria-busy={busy}>
      <section className="auditCover">
        <div>
          <small>
            <ShieldAlert size={17} />
            DECISÃO DE LANÇAMENTO
          </small>
          <strong>NO-GO</strong>
          <h2>Venda e produção bloqueadas</h2>
          <p>
            Este relatório registra evidências e lacunas. Nenhum parecer ou
            exportação autoriza uma ação comercial.
          </p>
        </div>
        <div className="auditButtons">
          <button
            className="primary"
            onClick={() => refresh(true)}
            disabled={!data || busy}
          >
            <Download size={16} />
            Exportar JSON
          </button>
          <button disabled={busy} onClick={() => refresh()}>
            <RefreshCw size={15} />
            Atualizar relatório
          </button>
        </div>
      </section>
      {error && <div role="alert">{error}</div>}
      {busy && <span role="status">Conferindo registros…</span>}
      {data && (
        <>
          <div className="auditStamp">
            <b>
              {data.version} · {time(data.generated)}
            </b>
            <span>{data.origin}</span>
          </div>
          <div className="auditPriorities">
            {data.priorities.map((v: string, i: number) => (
              <section key={i}>
                <small>
                  0{i + 1}
                  <ArrowRight size={15} />
                </small>
                {v}
              </section>
            ))}
          </div>
          <div
            role="group"
            aria-label="Seções do relatório"
            className="auditChoices"
          >
            {[
              "Plano operacional",
              "Áreas",
              "Agentes",
              "Histórico",
              "Diagnóstico CJ",
            ].map((v) => (
              <button
                key={v}
                aria-pressed={page === v}
                onClick={() => select(v)}
              >
                {v}
              </button>
            ))}
          </div>
          {page === "Plano operacional" && <Board api={api} read={read} />}
          {page === "Áreas" && (
            <section>
              <h2>Critérios de prontidão</h2>
              <p>
                Abra cada área para consultar origem, dependência e responsável.
                N/D indica ausência de prova suficiente na data da leitura.
              </p>
              {data.areas.map((r: Row) => (
                <details key={r.area}>
                  <summary>
                    <strong>{r.area}</strong>
                    <span>{r.status}</span>
                    <ChevronDown size={16} />
                  </summary>
                  <div className="auditProof">
                    <div>
                      <small>{r.origin}</small>
                      {r.evidence}
                    </div>
                    <div>
                      <small>
                        {r.owner} · Depende de {r.requires.toLowerCase()}
                      </small>
                      {r.next}
                    </div>
                  </div>
                </details>
              ))}
            </section>
          )}
          {page === "Agentes" && (
            <section>
              <h2>Dez perfis · última Assistida</h2>
              <p>
                D1 · tarefas REAL ONLY e registros de uso. Duas rodadas
                comprovam apenas o fluxo de texto na data indicada. O histórico
                anterior fica separado.
              </p>
              <div className="auditProfiles">
                {data.profiles.map((r: Row) => (
                  <div key={r.name}>
                    <b>{r.name}</b> · {r.area}
                    <small>{r.status}</small>
                    {r.next}
                  </div>
                ))}
              </div>
            </section>
          )}
          {page === "Histórico" && (
            <section>
              <h2>Registro histórico</h2>
              <p>{data.history.source}</p>
              {data.history.entries.map((v: string) => (
                <div key={v} className="auditEntry">
                  {v}
                </div>
              ))}
            </section>
          )}
          {page === "Diagnóstico CJ" && (
            <section>
              <h2>Product Details · teste de rota</h2>
              <p>
                O erro 1600300 da rota anterior indica parâmetros recusados. Não
                confirma ausência de SKU nem credencial inválida. Esta sonda só
                verifica a presença única do SKU na lista de variantes.
              </p>
              <div className="auditEntry">
                HTTP 400 · CJ 1600300 no último diagnóstico C4 do D1 ·{" "}
                {p.parameterErrorAt ? time(p.parameterErrorAt) : "N/D"}
              </div>
              <div className="auditEntry">
                Última sonda ·{" "}
                {p.last ? time(p.last.at) + " · " + p.last.label : "N/D"}
              </div>
              <div className="auditEntry">
                Reserva compartilhada · {p.points} pontos em {p.day} UTC
              </div>
              <p>
                Uma consulta para CJGJ1734054-Gray reserva 10 pontos, inclusive
                em caso de falha. Sem preço, estoque, frete ou aprovação.
              </p>
              {p.available && !paused && !read ? (
                <button disabled={busy || !!result} onClick={probe}>
                  Confirmar sonda única · 10 pontos
                </button>
              ) : (
                <small>
                  <LockKeyhole size={14} /> Sonda bloqueada. Exige autorização
                  específica, janela livre e configuração exclusiva de QA.
                </small>
              )}
              <p role="status">{result}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
