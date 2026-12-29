import { useState, useEffect } from "react";
import {
  ListChecks,
  RefreshCw,
  ShieldOff,
  FileCheck2,
  LockKeyhole,
} from "lucide-react";
import type { Row } from "../core";
import "./ops.css";
export function Operations({ api, paused, read }: Row) {
  const [state, set] = useState<Row>(),
    [stage, select] = useState("intake"),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  async function load() {
    try {
      set(await api("procedures"));
      warn("");
    } catch {
      set(undefined);
      warn("Checklist indisponível. Confira a sessão do titular em QA.");
    }
  }
  useEffect(() => {
    load();
  }, []);
  const row = state?.steps.find((s: Row) => s.stage === stage);
  async function review() {
    if (
      !row ||
      !state ||
      read ||
      busy ||
      !confirm(
        (row.reviewed ? "Retirar a revisão" : "Registrar a leitura") +
          " do procedimento? Sem efeito em pedidos, estoque ou pagamentos.",
      )
    )
      return;
    wait(true);
    try {
      await api("procedures", {
        id: crypto.randomUUID(),
        stage,
        edition: state.edition,
        version: row.version,
        decision: row.reviewed ? "revoke" : "review",
      });
      await load();
    } catch {
      warn("Revisão não confirmada. Atualize antes de continuar.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="procedures">
      <section>
        <div className="line">
          <h2>
            <ShieldOff size={17} />
            Pedidos não integrados
          </h2>
          <button onClick={load} disabled={busy}>
            <RefreshCw size={14} />
            Atualizar checklist
          </button>
        </div>
        <p>
          Quantidade, vendas e pagamentos · N/D. A permissão read_orders está
          fora do escopo. Nenhuma consulta de pedido está disponível.
        </p>
        <small>
          Revisão privada de procedimentos. Sem simulação, envio, alteração de
          estoque ou movimentação financeira.
        </small>
      </section>
      {error && (
        <p role="alert" className="neg">
          {error}
        </p>
      )}
      {!state && !error && <p role="status">Consultando procedimentos…</p>}
      {state && row && (
        <div className="proc-split">
          <section>
            <h2>
              <ListChecks size={17} />
              Procedimentos
            </h2>
            <div className="proc-menu">
              {state.steps.map((s: Row) => (
                <button
                  disabled={busy}
                  key={s.stage}
                  aria-pressed={row.stage === s.stage}
                  onClick={() => select(s.stage)}
                >
                  {s.title}
                  {s.reviewed && (
                    <FileCheck2 aria-label="Leitura registrada" size={15} />
                  )}
                </button>
              ))}
            </div>
          </section>
          <section>
            <small>
              EDIÇÃO {state.edition} · {row.actor} · SOMENTE ANÁLISE
            </small>
            <h2>{row.title}</h2>
            <p>Documentos e confirmações necessários para esta etapa</p>
            {row.proof.map((x: string) => (
              <div className="proc-gap" key={x}>
                <LockKeyhole size={15} />
                <span>{x}</span>
                <b>N/D</b>
              </div>
            ))}
            <div className="proc-note">
              <strong>Ponto de interrupção</strong>
              <p>{row.stop}</p>
            </div>
            <p>
              A leitura do checklist não comprova os requisitos e não autoriza
              transações.
            </p>
            <button
              className={row.reviewed ? "stop" : "primary"}
              disabled={read || busy || !!error || (paused && !row.reviewed)}
              onClick={review}
            >
              {row.reviewed ? "Revogar registro" : "Registrar leitura"}
            </button>
            {paused && (
              <p>Pausa ativa. Apenas consulta e retirada de revisão.</p>
            )}
            {row.history.map((h: Row) => (
              <p key={h.version}>
                v{h.version} ·{" "}
                {h.decision === "review"
                  ? "Leitura registrada"
                  : "Revisão retirada"}{" "}
                · Titular ·{" "}
                {new Date(h.at).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })}{" "}
                BRT
              </p>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
