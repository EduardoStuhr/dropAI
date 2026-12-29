import { useEffect, useState } from "react";
import { ArrowRight, RefreshCw, ShieldAlert, ListChecks } from "lucide-react";
import type { Row } from "../core";
import "./validation.css";
const names: Record<string, string> = {
  cabos: "Estojo de cabos",
  rolo: "Rolo tira-pelos",
  mala: "Organizador de mala",
};
const date = (at: number) =>
  new Date(at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) +
  " BRT";
const reasons: Record<string, string> = {
  gaps: "Lacunas revisadas",
  risk: "Risco ou restrição",
  cost: "Custo incompatível",
  market: "Mercado sem comprovação",
  identity: "Identidade divergente",
  withdraw: "Decisão retirada",
};
export function Validation({ api, paused, read, nav }: Row) {
  const [list, set] = useState<Row[]>(),
    [busy, work] = useState(false),
    [id, select] = useState(""),
    [reason, choose] = useState("risk"),
    [error, warn] = useState(""),
    [now, clock] = useState(Date.now);
  const c = list?.find((x) => x.id === id) ?? list?.[0];
  async function load() {
    try {
      const r = await api("eligibility");
      set(r.list);
      clock(Date.now());
    } catch {
      set(undefined);
      warn("Consulta indisponível. Verifique o acesso do titular no QA.");
    }
  }
  useEffect(() => {
    load();
    const t = setInterval(() => clock(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  async function save(action: string, why: string) {
    if (
      !c ||
      busy ||
      !confirm(
        names[c.topic] +
          " • " +
          reasons[why] +
          "? Registro interno sem autorização de venda.",
      )
    )
      return;
    work(true);
    warn("");
    try {
      await api("eligibility", {
        candidate: c.id,
        version: c.version,
        snapshot: c.snapshot,
        id: crypto.randomUUID(),
        action,
        reason: why,
      });
    } catch {
      warn(
        "Decisão não confirmada. Confira o histórico e as fontes antes de tentar novamente.",
      );
    } finally {
      await load();
      work(false);
    }
  }
  const stale = c && c.until <= now;
  const disabled = read || busy || paused || stale || !c?.valid || c.rejected;
  return (
    <div className="vcheck">
      <section>
        <div className="line">
          <h2>Elegibilidade no Brasil</h2>
          <button
            disabled={busy}
            onClick={() => {
              warn("");
              load();
            }}
          >
            <RefreshCw size={15} />
            Atualizar matriz
          </button>
        </div>
        <p>
          A revisão registra lacunas. A venda e a publicação continuam
          bloqueadas. Mercado Livre Trends e Google Trends estão sem acesso
          autorizado.
        </p>
        {error && (
          <p className="neg" role="alert">
            {error}
          </p>
        )}
        {!list && !error && <p role="status">Conferindo as fontes…</p>}
        {list && !c && (
          <>
            <h3>Sem candidato registrado</h3>
            <p>Comece indicando um tema para pesquisa no Radar.</p>
            <button onClick={() => nav(3)}>
              Abrir Radar <ArrowRight size={15} />
            </button>
          </>
        )}
        <div className="row">
          {list?.map((x) => (
            <button
              key={x.id}
              aria-pressed={x.id === c?.id}
              onClick={() => {
                select(x.id);
                choose("risk");
              }}
            >
              {names[x.topic]}
            </button>
          ))}
        </div>
      </section>
      {c && (
        <>
          <section>
            <div className="line">
              <h2>
                <ShieldAlert size={19} />
                {names[c.topic]} · não elegível
              </h2>
              <span>
                {stale && !c.rejected ? "Atualização necessária" : c.decision} ·
                v{c.version}
              </span>
            </div>
            <p>
              Indicação de {date(c.observed)} · {c.status} · Margem N/D · CAC
              N/D
            </p>
            {stale && (
              <p role="status">
                A janela de evidência terminou. Atualize a matriz para revisar
                os vínculos.
              </p>
            )}
            {c.checks.map((x: Row) => (
              <div className="vrow" key={x.key}>
                <div>
                  <strong>{x.title}</strong>
                  <small>
                    {x.evidence && x.evidence.expires <= now
                      ? "Expirada"
                      : x.type}
                  </small>
                </div>
                <div>
                  {x.risk}
                  {x.evidence && (
                    <details>
                      <summary>
                        {x.evidence.origin} · {date(x.evidence.observed)}
                      </summary>
                      <small>
                        {x.evidence.scope} · {x.evidence.unit} · até{" "}
                        {date(x.evidence.expires)} · {x.evidence.id}
                      </small>
                    </details>
                  )}
                </div>
                <div>{x.next}</div>
              </div>
            ))}
          </section>
          <section>
            <h2>
              <ListChecks size={18} />
              Parecer do titular
            </h2>
            <p>
              Conferir não certifica o produto. Reprovar bloqueia o uso do
              vínculo. A retirada da decisão mantém a trilha.
            </p>
            {paused && (
              <p>Pausa ativa. Apenas a retirada de decisão está disponível.</p>
            )}
            <div className="row">
              <button
                disabled={disabled || c.current}
                onClick={() => save("review", "gaps")}
              >
                Registrar revisão
              </button>
              <select
                disabled={disabled}
                aria-label="Motivo da reprovação"
                value={reason}
                onChange={(e) => choose(e.target.value)}
              >
                {["risk", "cost", "identity", "market"].map((k) => (
                  <option value={k} key={k}>
                    {reasons[k]}
                  </option>
                ))}
              </select>
              <button
                disabled={disabled}
                className="stop"
                onClick={() => save("reject", reason)}
              >
                Reprovar
              </button>
              <button
                disabled={
                  busy ||
                  read ||
                  !c.version ||
                  c.history[0]?.action === "revoke"
                }
                onClick={() => save("revoke", "withdraw")}
              >
                Revogar decisão
              </button>
            </div>
            {c.history.map((h: Row) => (
              <p key={h.version}>
                v{h.version} · Titular via Access · {date(h.at)} ·{" "}
                {h.action === "reject" ? "Reprovação • " : ""}
                {reasons[h.reason]}
              </p>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
